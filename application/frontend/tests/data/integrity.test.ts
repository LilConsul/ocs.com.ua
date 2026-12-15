import { describe, expect, it } from "bun:test";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { join, relative } from "node:path";
import { parse } from "yaml";
import {
	cityProblems,
	entryProblems,
	REQUIRED_FIELDS,
	taxonomyProblems,
} from "@/cms/content-rules";
import { collections } from "@/content.config";
import cityData from "@/data/city-coordinates.json";
import companyData from "@/data/company.json";
import documentsData from "@/data/documents.json";
import equipmentTypes from "@/data/equipment-types.json";
import icons from "@/data/icons.json";
import industries from "@/data/industries.json";
import partnersData from "@/data/partners.json";
import { getInlineTranslations } from "@/i18n/inline";
import { EQUIPMENT_SLUGS, SECTORS } from "@/lib/contact/options";
import { termLang } from "@/lib/search-terms";

const CONTENT_DIR = join(import.meta.dir, "../../src/content/equipment");
const FRONTEND_DIR = join(import.meta.dir, "../..");

// Content keeps the public-style path (/assets/...); the file itself lives under src/assets/
const missingFromSrcAssets = (path: string) =>
	!existsSync(join(FRONTEND_DIR, "src", decodeURIComponent(path)));

function walk(dir: string): string[] {
	return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
		d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]
	);
}

const files = walk(CONTENT_DIR)
	.filter((f) => f.endsWith(".md"))
	.map((f) => relative(CONTENT_DIR, f).replaceAll("\\", "/"));

const frontmatter = (file: string) => {
	const raw = readFileSync(join(CONTENT_DIR, file), "utf8");
	const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
	if (!match) throw new Error(`${file}: missing frontmatter`);
	return parse(match[1]);
};

describe("equipment content", () => {
	it("finds content files", () => {
		expect(files.length).toBeGreaterThan(0);
	});

	it("names every file <slug>.<en|ua>.md", () => {
		const bad = files.filter((f) => !/^[a-z0-9-]+\/_?[a-z0-9-]+\.(en|ua)\.md$/.test(f));
		expect(bad).toEqual([]);
	});

	it("has a translation for every file (en <-> ua)", () => {
		const set = new Set(files);
		const missing = files
			.map((f) => f.replace(/\.(en|ua)\.md$/, (_m, l) => `.${l === "en" ? "ua" : "en"}.md`))
			.filter((counterpart) => !set.has(counterpart));
		expect(missing).toEqual([]);
	});

	it("keeps every product in a folder that is a known category slug", () => {
		const slugs = new Set(equipmentTypes.en.categories.map((c) => c.slug));
		const unknown = files.map((f) => f.split("/")[0]).filter((dir) => !slugs.has(dir));
		expect(unknown).toEqual([]);
	});

	it("passes the shared CMS rules in both languages (title and description)", () => {
		const problems = files
			.filter((f) => f.endsWith(".ua.md") && !f.split("/")[1].startsWith("_"))
			.flatMap((f) => {
				const en = f.replace(".ua.md", ".en.md");
				return entryProblems("equipment", {
					ua: frontmatter(f),
					en: files.includes(en) ? frontmatter(en) : undefined,
				}).map((p) => `${f}: ${p}`);
			});
		expect(problems).toEqual([]);
	});

	it("matches the content schema", () => {
		const schema = (collections.equipment as any).schema;
		const failures = files
			.map((f) => ({ f, result: schema.safeParse(frontmatter(f)) }))
			.filter(({ result }) => !result.success)
			.map(({ f, result }) => `${f}: ${result.error.issues.map((i: any) => i.message).join("; ")}`);
		expect(failures).toEqual([]);
	});

	it("accepts only Wipotec or Mesutronic as the manufacturer", () => {
		const schema = (collections.equipment as any).schema;
		for (const manufacturer of ["Wipotec", "Mesutronic", null, undefined]) {
			expect(schema.safeParse({ title: "X", manufacturer }).success).toBe(true);
		}
		expect(schema.safeParse({ title: "X", manufacturer: "Siemens" }).success).toBe(false);
	});

	it("falls back to '???' when title or spec fields are missing or empty", () => {
		const eqSchema = (collections.equipment as any).schema;
		const emptyTitle = eqSchema.parse({ title: "" });
		expect(emptyTitle.title).toBe("???");

		const missingTitle = eqSchema.parse({});
		expect(missingTitle.title).toBe("???");

		// Flat specs with fallback
		const flatSpecsFallback = eqSchema.parse({
			title: "Product",
			specs: [{ label: "", value: "10kg" }, { label: "Speed" }],
		});
		expect(flatSpecsFallback.specs[0].label).toBe("???");
		expect(flatSpecsFallback.specs[0].value).toBe("10kg");
		expect(flatSpecsFallback.specs[1].label).toBe("Speed");
		expect(flatSpecsFallback.specs[1].value).toBe("???");

		// Grouped specs with fallback
		const groupedSpecs = eqSchema.parse({
			title: "Product",
			specs: [
				{
					title: "Group 1",
					items: [{ label: "Max Speed", value: "150 ppm" }, { label: "" }],
				},
			],
		});
		expect(groupedSpecs.specs[0].title).toBe("Group 1");
		expect(groupedSpecs.specs[0].items[0].label).toBe("Max Speed");
		expect(groupedSpecs.specs[0].items[0].value).toBe("150 ppm");
		expect(groupedSpecs.specs[0].items[1].label).toBe("???");
		expect(groupedSpecs.specs[0].items[1].value).toBe("???");

		const wikiSchema = (collections.wiki as any).schema;
		const wikiMissingTitle = wikiSchema.parse({});
		expect(wikiMissingTitle.title).toBe("???");
	});

	it("uses the same order in both languages of a product", () => {
		const mismatched = files
			.filter((f) => f.endsWith(".en.md"))
			.filter((f) => {
				const en = frontmatter(f);
				const ua = frontmatter(f.replace(".en.md", ".ua.md"));
				return en.order !== ua.order;
			});
		expect(mismatched).toEqual([]);
	});

	it("stores industries only in the ua file (industries is not i18n)", () => {
		const withIndustries = files
			.filter((f) => f.endsWith(".en.md"))
			.filter((f) => (frontmatter(f).industries ?? []).length > 0);
		expect(withIndustries).toEqual([]);
	});

	it("references only gallery images that exist in src/assets", () => {
		const missing = files.flatMap((f) =>
			((frontmatter(f).gallery ?? []) as string[])
				.filter(missingFromSrcAssets)
				.map((img) => `${f}: ${img}`)
		);
		expect(missing).toEqual([]);
	});

	it("keeps file_name equal to the file's base name (CMS names files from it)", () => {
		const mismatched = files
			.filter((f) => !f.includes("/_"))
			.filter((f) => frontmatter(f).file_name !== f.split("/")[1].replace(/\.(en|ua)\.md$/, ""));
		expect(mismatched).toEqual([]);
	});
});

describe("decap cms equipment collection", () => {
	const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
	const collection = parse(readFileSync(templatePath, "utf8")).collections?.find(
		(c: any) => c.name === "equipment"
	);

	it("keeps the Category dropdown as meta.path so products can move between categories", () => {
		expect(collection.meta?.path?.widget).toBe("select");
	});

	it("has a required, Latin-only file_name field shared by both locales", () => {
		const field = collection.fields.find((f: any) => f.name === "file_name");
		expect(field.widget).toBe("string");
		expect(field.required).not.toBe(false);
		expect(field.i18n).toBe("duplicate");
		const [regex] = field.pattern;
		expect(new RegExp(regex).test("hc-a-md")).toBe(true);
		expect(new RegExp(regex).test("контрольно-ваги")).toBe(false);
		expect(new RegExp(regex).test("HC A")).toBe(false);
	});

	it("offers an optional manufacturer select shared by both locales", () => {
		const field = collection.fields.find((f: any) => f.name === "manufacturer");
		expect(field.widget).toBe("select");
		expect(field.required).toBe(false);
		expect(field.i18n).toBe("duplicate");
		expect(field.options).toEqual(["Wipotec", "Mesutronic"]);
	});

	it("does not rely on a slug template (ignored when meta.path is set)", () => {
		expect(collection.slug).toBeUndefined();
	});
});

describe("shared CMS rules on the data files", () => {
	it("keeps the category lists consistent in both languages", () => {
		expect(
			taxonomyProblems("Category", {
				ua: equipmentTypes.ua.categories,
				en: equipmentTypes.en.categories,
			})
		).toEqual([]);
	});

	it("keeps the industry lists consistent in both languages", () => {
		expect(
			taxonomyProblems("Industry", {
				ua: industries.ua.industries,
				en: industries.en.industries,
			})
		).toEqual([]);
	});

	it("keeps city names unique", () => {
		expect(cityProblems(cityData.cities)).toEqual([]);
	});
});

describe("equipment categories data", () => {
	it("has the same slugs in the same order in en and ua", () => {
		expect(equipmentTypes.ua.categories.map((c) => c.slug)).toEqual(
			equipmentTypes.en.categories.map((c) => c.slug)
		);
	});

	it("has unique slugs", () => {
		const slugs = equipmentTypes.en.categories.map((c) => c.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
	});

	it("only references icons that exist in icons.json", () => {
		const known = new Set(icons.map((i) => i.value));
		const unknown = [...equipmentTypes.en.categories, ...equipmentTypes.ua.categories]
			.map((c) => c.icon)
			.filter((icon) => !known.has(icon));
		expect(unknown).toEqual([]);
	});

	it("has a title and description for every category", () => {
		for (const c of [...equipmentTypes.en.categories, ...equipmentTypes.ua.categories]) {
			expect(c.title.trim()).not.toBe("");
			expect(c.description.trim()).not.toBe("");
		}
	});
});

describe("industries data", () => {
	it("has the same slugs in the same order in en and ua", () => {
		expect(industries.ua.industries.map((i) => i.slug)).toEqual(
			industries.en.industries.map((i) => i.slug)
		);
	});

	it("has unique slugs", () => {
		const slugs = industries.en.industries.map((i) => i.slug);
		expect(new Set(slugs).size).toBe(slugs.length);
	});

	it("only references icons that exist in icons.json", () => {
		const known = new Set(icons.map((i) => i.value));
		const unknown = [...industries.en.industries, ...industries.ua.industries]
			.map((i) => i.icon)
			.filter((icon) => !known.has(icon));
		expect(unknown).toEqual([]);
	});

	it("has a title and description for every industry", () => {
		for (const i of [...industries.en.industries, ...industries.ua.industries]) {
			expect(i.title.trim()).not.toBe("");
			expect(i.description.trim()).not.toBe("");
		}
	});
});

describe("product industries", () => {
	it("tags products only with industries listed in industries.json", () => {
		const known = new Set(industries.en.industries.map((i) => i.slug));
		const unknown = files.flatMap((f) =>
			((frontmatter(f).industries ?? []) as string[])
				.filter((slug) => !known.has(slug))
				.map((slug) => `${f}: ${slug}`)
		);
		expect(unknown).toEqual([]);
	});

	it("has at least one product for every listed industry (read from ua files)", () => {
		const used = new Set(
			files
				.filter((f) => f.endsWith(".ua.md"))
				.flatMap((f) => (frontmatter(f).industries ?? []) as string[])
		);
		const empty = industries.ua.industries.map((i) => i.slug).filter((s) => !used.has(s));
		expect(empty).toEqual([]);
	});
});

describe("contact form options", () => {
	it("offers only equipment slugs that exist, plus the form-only spare parts", () => {
		const slugs = new Set(equipmentTypes.en.categories.map((c) => c.slug));
		expect(EQUIPMENT_SLUGS.filter((s) => s !== "spare-parts" && !slugs.has(s))).toEqual([]);
		expect(EQUIPMENT_SLUGS).toContain("spare-parts");
	});

	it("covers every category except catchweigher", () => {
		const expected = equipmentTypes.en.categories
			.map((c) => c.slug)
			.filter((s) => s !== "catchweigher")
			.sort();
		const actual = EQUIPMENT_SLUGS.filter((s) => s !== "spare-parts").sort();
		expect(actual).toEqual(expected as typeof actual);
	});

	it("offers the food industry sector alongside the other sectors", () => {
		expect([...SECTORS]).toEqual([
			"Food Industry",
			"Pharmaceutical",
			"Cosmetics",
			"Logistics & Distribution",
			"Other",
		]);
	});

	it("has a Ukrainian translation for every sector (used in the email)", () => {
		const t = getInlineTranslations("ua");
		const untranslated = SECTORS.filter((s) => t(s) === s);
		expect(untranslated).toEqual([]);
	});
});

describe("authorization documents data", () => {
	it("has wipotec and mesutronic string keys", () => {
		expect(typeof documentsData.wipotec).toBe("string");
		expect(typeof documentsData.mesutronic).toBe("string");
	});

	it("points to files that exist when path is non-empty", () => {
		const publicDir = join(import.meta.dir, "../../public");
		for (const [, path] of Object.entries(documentsData)) {
			if (path) {
				const filePath = join(publicDir, path);
				const exists = existsSync(filePath);
				expect(exists).toBe(true);
			}
		}
	});
});

describe("company data", () => {
	it("has localized company names (full and short) for en and ua", () => {
		for (const lang of ["en", "ua"] as const) {
			expect((companyData as any).name?.[lang]?.trim()).not.toBe("");
			expect((companyData as any).shortName?.[lang]?.trim()).not.toBe("");
		}
		expect((companyData as any).name.en).toBe("OS-Technology Ukraine");
		expect((companyData as any).name.ua).toBe("ОС-Технолоджи Україна");
		expect((companyData as any).shortName.en).toBe("OS-Technology");
		expect((companyData as any).shortName.ua).toBe("ОС-Технолоджи");
	});

	it("has phone number string", () => {
		expect(typeof companyData.phone).toBe("string");
		expect(companyData.phone.trim()).not.toBe("");
	});

	it("has email address string", () => {
		expect(typeof companyData.email).toBe("string");
		expect(companyData.email.trim()).not.toBe("");
	});

	it("has contactPerson names in en and ua", () => {
		expect(companyData.contactPerson.en.name.trim()).not.toBe("");
		expect(companyData.contactPerson.ua.name.trim()).not.toBe("");
	});

	it("has workingHours in en and ua", () => {
		expect(companyData.workingHours.en.trim()).not.toBe("");
		expect(companyData.workingHours.ua.trim()).not.toBe("");
	});

	it("has address in en and ua with all subfields", () => {
		for (const lang of ["en", "ua"] as const) {
			const addr = companyData.address[lang];
			expect(addr.street.trim()).not.toBe("");
			expect(addr.city.trim()).not.toBe("");
			expect(addr.postalCode.trim()).not.toBe("");
			expect(addr.country.trim()).not.toBe("");
		}
	});

	it("has geo coordinates with valid latitude and longitude numbers", () => {
		expect(typeof (companyData as any).geo?.latitude).toBe("number");
		expect(typeof (companyData as any).geo?.longitude).toBe("number");
		expect((companyData as any).geo.latitude).toBeGreaterThan(44);
		expect((companyData as any).geo.latitude).toBeLessThan(53);
		expect((companyData as any).geo.longitude).toBeGreaterThan(22);
		expect((companyData as any).geo.longitude).toBeLessThan(41);
	});

	it("has structured opening hours with days array and opens/closes time strings", () => {
		const hours = (companyData as any).openingHours;
		expect(Array.isArray(hours?.days)).toBe(true);
		expect(hours.days.length).toBeGreaterThan(0);
		expect(typeof hours.opens).toBe("string");
		expect(typeof hours.closes).toBe("string");
	});

	it("has priceRange string", () => {
		expect(typeof companyData.priceRange).toBe("string");
		expect(companyData.priceRange.trim()).not.toBe("");
	});

	it("has sameAs array (may be empty)", () => {
		expect(Array.isArray(companyData.sameAs)).toBe(true);
		for (const url of companyData.sameAs) {
			expect(url).toMatch(/^https?:\/\//);
		}
	});
});

describe("decap cms site-data collection", () => {
	const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
	// Replace template tokens with dummy values so it parses valid YAML
	const parsed = parse(readFileSync(templatePath, "utf8").replace(/__[A-Z0-9_]+__/g, '""'));
	const siteData = parsed.collections?.find((c: any) => c.name === "site-data");
	const fileEntry = (name: string) => siteData.files.find((f: any) => f.name === name);

	it("groups the small data files into one collection", () => {
		expect(siteData).toBeDefined();
		expect(siteData.label).toBe("Site Data");
		expect(siteData.files.map((f: any) => f.name)).toEqual([
			"company-info",
			"authorization-letters",
			"privacy-policy",
			"terms-of-use",
			"partner-list",
			"city-list",
		]);
	});

	it("no longer has the separate collections", () => {
		for (const name of ["company", "documents", "partners", "cities"]) {
			expect(parsed.collections.find((c: any) => c.name === name)).toBeUndefined();
		}
	});

	it("configures the documents file", () => {
		const file = fileEntry("authorization-letters");
		expect(file.file).toBe("application/frontend/src/data/documents.json");
		expect(file.media_folder).toBe("../../public/assets/documents");
		expect(file.public_folder).toBe("/assets/documents");
	});

	it("configures the company file", () => {
		const file = fileEntry("company-info");
		expect(file.file).toBe("application/frontend/src/data/company.json");
		expect(file.format).toBe("json");
	});
});

describe("decap cms industries", () => {
	const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
	const raw = readFileSync(templatePath, "utf8");
	const parsed = parse(raw.replace(/__[A-Z0-9_]+__/g, '""'));

	it("edits industries.json as a file entry beside the equipment types", () => {
		const collection = parsed.collections?.find((c: any) => c.name === "equipment-categories");
		const names = collection.files.map((f: any) => f.name);
		expect(names).toEqual(["equipment-types", "industries"]);

		const file = collection.files.find((f: any) => f.name === "industries");
		expect(file.file).toBe("application/frontend/src/data/industries.json");
		expect(file.format).toBe("json");
		expect(file.fields[0].name).toBe("industries");
	});

	it("generates the product industry options and filters instead of hardcoding them", () => {
		expect(raw).toContain("__INDUSTRY_OPTIONS__");
		expect(raw).toContain("__INDUSTRY_FILTERS__");
		expect(raw).not.toContain('value: "general"');
		expect(raw).not.toContain('value: "chemical"');
	});
});

describe("wiki content", () => {
	const WIKI_DIR = join(import.meta.dir, "../../src/content/wiki");

	const wikiFiles = existsSync(WIKI_DIR)
		? walk(WIKI_DIR)
				.filter((f) => f.endsWith(".md"))
				.map((f) => relative(WIKI_DIR, f).replaceAll("\\", "/"))
		: [];

	const parseWikiFrontmatter = (file: string) => {
		const raw = readFileSync(join(WIKI_DIR, file), "utf8");
		const match = raw.match(/^---\r?\n([\s\S]*?)\r?\n---/);
		if (!match) throw new Error(`${file}: missing frontmatter`);
		return parse(match[1]);
	};

	it("finds wiki content files", () => {
		expect(wikiFiles.length).toBeGreaterThan(0);
	});

	it("names every wiki file <slug>.<en|ua>.md", () => {
		const bad = wikiFiles.filter((f) => !/^[a-z0-9-]+\.(en|ua)\.md$/.test(f));
		expect(bad).toEqual([]);
	});

	it("has a translation for every wiki file (en <-> ua)", () => {
		const set = new Set(wikiFiles);
		const missing = wikiFiles
			.map((f) => f.replace(/\.(en|ua)\.md$/, (_m, l) => `.${l === "en" ? "ua" : "en"}.md`))
			.filter((counterpart) => !set.has(counterpart));
		expect(missing).toEqual([]);
	});

	it("keeps file_name equal to the file's base name (CMS names files from it)", () => {
		const mismatched = wikiFiles.filter(
			(f) => parseWikiFrontmatter(f).file_name !== f.replace(/\.(en|ua)\.md$/, "")
		);
		expect(mismatched).toEqual([]);
	});

	it("references only cover images that exist in src/assets", () => {
		const missing = wikiFiles
			.map((f) => ({ f, cover: parseWikiFrontmatter(f).coverImage as string | undefined }))
			.filter(({ cover }) => cover && missingFromSrcAssets(cover))
			.map(({ f, cover }) => `${f}: ${cover}`);
		expect(missing).toEqual([]);
	});

	it("links articles only to equipment categories that exist", () => {
		const slugs = new Set(equipmentTypes.en.categories.map((c) => c.slug));
		const unknown = wikiFiles.flatMap((f) =>
			((parseWikiFrontmatter(f).equipmentCategories ?? []) as string[])
				.filter((slug) => !slugs.has(slug))
				.map((slug) => `${f}: ${slug}`)
		);
		expect(unknown).toEqual([]);
	});

	it("passes the shared CMS rules in both languages (title, description and body)", () => {
		const read = (file: string) => {
			const raw = readFileSync(join(WIKI_DIR, file), "utf8");
			const body = raw.replace(/^---\r?\n[\s\S]*?\r?\n---/, "");
			return { ...parseWikiFrontmatter(file), body };
		};
		const problems = wikiFiles
			.filter((f) => f.endsWith(".ua.md"))
			.flatMap((f) => {
				const en = f.replace(".ua.md", ".en.md");
				return entryProblems("wiki", {
					ua: read(f),
					en: wikiFiles.includes(en) ? read(en) : undefined,
				}).map((p) => `${f}: ${p}`);
			});
		expect(problems).toEqual([]);
	});

	it("matches the wiki content schema", () => {
		const schema = (collections as any).wiki?.schema;
		expect(schema).toBeDefined();
		const failures = wikiFiles
			.map((f) => ({ f, result: schema.safeParse(parseWikiFrontmatter(f)) }))
			.filter(({ result }) => !result.success)
			.map(({ f, result }) => `${f}: ${result.error.issues.map((i: any) => i.message).join("; ")}`);
		expect(failures).toEqual([]);
	});
});

describe("decap cms wiki collection", () => {
	it("configures wiki folder collection in _config.template.yml", () => {
		const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
		const raw = readFileSync(templatePath, "utf8");
		const parsed = parse(raw.replace(/__[A-Z0-9_]+__/g, '""'));
		const wikiCollection = parsed.collections?.find((c: any) => c.name === "wiki");
		expect(wikiCollection).toBeDefined();
		expect(wikiCollection.label).toBe("Wiki");
		expect(wikiCollection.folder).toBe("application/frontend/src/content/wiki");
		expect(wikiCollection.i18n).toBe(true);
	});

	it("has a required, Latin-only file_name field shared by both locales", () => {
		const raw = readFileSync(
			join(import.meta.dir, "../../src/pages/admin/_config.template.yml"),
			"utf8"
		);
		const parsed = parse(raw.replace(/__[A-Z0-9_]+__/g, '""'));
		const wikiCollection = parsed.collections.find((c: any) => c.name === "wiki");
		const field = wikiCollection.fields.find((f: any) => f.name === "file_name");
		expect(field.widget).toBe("string");
		expect(field.required).not.toBe(false);
		expect(field.i18n).toBe("duplicate");
		const [regex] = field.pattern;
		expect(new RegExp(regex).test("load-cell")).toBe(true);
		expect(new RegExp(regex).test("Load Cell")).toBe(false);
		// The patched Decap names files from file_name only when the collection has a meta.path
		expect(wikiCollection.meta?.path?.widget).toBe("hidden");
		expect(wikiCollection.meta?.path?.default).toBe("/");
	});

	it("allows deleting wiki articles and products", () => {
		const raw = readFileSync(
			join(import.meta.dir, "../../src/pages/admin/_config.template.yml"),
			"utf8"
		);
		const parsed = parse(raw.replace(/__[A-Z0-9_]+__/g, '""'));
		for (const name of ["wiki", "equipment"]) {
			expect(parsed.collections.find((c: any) => c.name === name).delete).toBe(true);
		}
	});
});

describe("city coordinates data", () => {
	const cities = (cityData as any).cities as {
		name: { en: string; ua: string };
		lat: number;
		lng: number;
	}[];

	it("is a non-empty list under a cities key", () => {
		expect(Array.isArray(cities)).toBe(true);
		expect(cities.length).toBeGreaterThan(0);
	});

	it("has unique English names (partners reference a city by name.en)", () => {
		const names = cities.map((c) => c.name.en);
		expect(new Set(names).size).toBe(names.length);
	});

	it("has English and Ukrainian names for every city", () => {
		for (const c of cities) {
			expect(c.name.en.trim()).not.toBe("");
			expect(c.name.ua.trim()).not.toBe("");
		}
	});

	it("places every city inside Ukraine's bounding box", () => {
		for (const c of cities) {
			expect(c.lat).toBeGreaterThan(44);
			expect(c.lat).toBeLessThan(53);
			expect(c.lng).toBeGreaterThan(22);
			expect(c.lng).toBeLessThan(41);
		}
	});
});

describe("partners data", () => {
	const sectors = Object.entries(partnersData) as [string, any[]][];

	it("has exactly the food, household and pharma sectors", () => {
		expect(Object.keys(partnersData).sort()).toEqual(["food", "household", "pharma"]);
	});

	it("has English and Ukrainian names for every partner", () => {
		for (const [, partners] of sectors) {
			for (const p of partners) {
				expect(p.name.en.trim()).not.toBe("");
				expect(p.name.ua.trim()).not.toBe("");
			}
		}
	});

	it("only references cities that exist in city-coordinates.json", () => {
		const known = new Set(
			((cityData as any).cities as { name: { en: string } }[]).map((c) => c.name.en)
		);
		const unknown = sectors.flatMap(([sector, partners]) =>
			partners.flatMap((p) =>
				((p.adres ?? []) as string[])
					.filter((city) => !known.has(city))
					.map((city) => `${sector}/${p.name.en}: ${city}`)
			)
		);
		expect(unknown).toEqual([]);
	});

	it("references only logos that exist in src/assets", () => {
		const missing = sectors.flatMap(([sector, partners]) =>
			partners
				.filter((p) => p.logo && missingFromSrcAssets(p.logo))
				.map((p) => `${sector}/${p.name.en}: ${p.logo}`)
		);
		expect(missing).toEqual([]);
	});
});

describe("decap cms partners and cities files", () => {
	const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
	const parsed = parse(readFileSync(templatePath, "utf8").replace(/__[A-Z0-9_]+__/g, '""'));
	const siteData = parsed.collections?.find((c: any) => c.name === "site-data");
	const partnerFile = siteData?.files.find((f: any) => f.name === "partner-list");
	const cityFile = siteData?.files.find((f: any) => f.name === "city-list");

	it("edits partners.json with one list per sector", () => {
		expect(partnerFile).toBeDefined();
		const file = partnerFile;
		expect(file.file).toBe("application/frontend/src/data/partners.json");
		expect(file.format).toBe("json");
		expect(file.fields.map((f: any) => f.name)).toEqual(["food", "household", "pharma"]);
	});

	it("gives every sector the same partner fields", () => {
		const [food, household, pharma] = partnerFile.fields;
		expect(food.fields.map((f: any) => f.name)).toEqual([
			"name",
			"website",
			"logo",
			"equipment",
			"adres",
		]);
		expect(household.fields).toEqual(food.fields);
		expect(pharma.fields).toEqual(food.fields);
	});

	it("picks partner cities from the cities file through a relation", () => {
		const adres = partnerFile.fields[0].fields.find((f: any) => f.name === "adres");
		expect(adres.widget).toBe("relation");
		expect(adres.multiple).toBe(true);
		expect(adres.collection).toBe("site-data");
		expect(adres.file).toBe(cityFile.name);
		expect(adres.value_field).toBe("cities.*.name.en");
	});

	it("edits city-coordinates.json as a list of cities", () => {
		expect(cityFile).toBeDefined();
		const file = cityFile;
		expect(file.file).toBe("application/frontend/src/data/city-coordinates.json");
		expect(file.format).toBe("json");
		expect(file.fields[0].name).toBe("cities");
		const names = file.fields[0].fields.map((f: any) => f.name);
		expect(names).toEqual(["name", "lat", "lng"]);
	});

	it("keeps partner logos under src/assets/partners", () => {
		const file = partnerFile;
		expect(file.media_folder).toBe("../../src/assets/partners");
		expect(file.public_folder).toBe("/assets/partners");
	});

	it("saves product gallery and wiki cover images to src/assets but keeps /assets paths", () => {
		const collections = parsed.collections as any[];
		const equipment = collections.find((c) => c.name === "equipment");
		const gallery = equipment.fields.find((f: any) => f.name === "gallery").field;
		expect(gallery.media_folder).toBe("/application/frontend/src/assets/equipment");
		expect(gallery.public_folder).toBe("/assets/equipment");
		const wiki = collections.find((c) => c.name === "wiki");
		const cover = wiki.fields.find((f: any) => f.name === "coverImage");
		expect(cover.media_folder).toBe("/application/frontend/src/assets/wiki");
		expect(cover.public_folder).toBe("/assets/wiki");
		expect(parsed.media_folder).toBe("application/frontend/public/assets");
		expect(parsed.public_folder).toBe("/assets");
	});

	it("never allows deleting the data files", () => {
		expect(siteData.delete).toBe(false);
	});
});

describe("search terms", () => {
	const withProducts = ["checkweigher", "catchweigher", "metal-detectors", "track-and-trace"];
	type Terms = { slug: string; searchTerms?: string[] };
	const bySlug = (lang: "ua" | "en", slug: string) =>
		(equipmentTypes[lang].categories as Terms[]).find((c) => c.slug === slug);

	it("gives every ua category with products Ukrainian and Russian terms", () => {
		for (const slug of withProducts) {
			const langs = (bySlug("ua", slug)?.searchTerms ?? []).map(termLang);
			expect(langs).toContain("uk");
			expect(langs).toContain("ru");
		}
	});

	it("gives every en category with products search terms", () => {
		for (const slug of withProducts) {
			expect(bySlug("en", slug)?.searchTerms?.length ?? 0).toBeGreaterThan(0);
		}
	});

	it("keeps every list at 15 entries or fewer", () => {
		const tooLong: string[] = [];
		for (const lang of ["ua", "en"] as const) {
			for (const c of equipmentTypes[lang].categories as Terms[]) {
				if ((c.searchTerms?.length ?? 0) > 15) tooLong.push(`${lang}/${c.slug}`);
			}
		}
		for (const file of files) {
			const fm = frontmatter(file);
			if ((fm.searchTerms?.length ?? 0) > 15) tooLong.push(file);
		}
		expect(tooLong).toEqual([]);
	});

	it("caps every searchTerms list at 15 entries in the CMS", () => {
		const templatePath = join(import.meta.dir, "../../src/pages/admin/_config.template.yml");
		const raw = readFileSync(templatePath, "utf8");
		const fields = [...raw.matchAll(/\{[^{}\n]*name: "searchTerms"[^{}\n]*\}/g)].map((m) =>
			parse(m[0])
		);
		expect(fields.length).toBe(2);
		for (const field of fields) expect(field.max).toBe(15);
	});
});

describe("cms config enforces content rules", () => {
	const raw = readFileSync(
		join(import.meta.dir, "../../src/pages/admin/_config.template.yml"),
		"utf8"
	);
	const parsed = parse(raw.replace(/__[A-Z0-9_]+__/g, '""'));
	const collection = (name: string) => parsed.collections.find((c: any) => c.name === name);
	const siteFile = (name: string) =>
		collection("site-data").files.find((f: any) => f.name === name);
	const taxonomyFields = (file: string, list: string) =>
		collection("equipment-categories")
			.files.find((f: any) => f.name === file)
			.fields.find((f: any) => f.name === list).fields;

	it("lists every required, translated field of equipment and wiki in the shared rules", () => {
		for (const name of ["equipment", "wiki"]) {
			const required = collection(name)
				.fields.filter((f: any) => f.required !== false && f.i18n === true)
				.map((f: any) => f.name)
				.sort();
			expect(REQUIRED_FIELDS[name].slice().sort()).toEqual(required);
		}
	});

	it("requires a description for every category and industry", () => {
		for (const [file, list] of [
			["equipment-types", "categories"],
			["industries", "industries"],
		]) {
			const field = taxonomyFields(file, list).find((f: any) => f.name === "description");
			expect(field.required).not.toBe(false);
		}
	});

	it("limits city and company coordinates to Ukraine, as the data tests do", () => {
		const cityFields = siteFile("city-list").fields[0].fields;
		const companyGeo = siteFile("company-info").fields.find((f: any) => f.name === "geo").fields;
		for (const fields of [cityFields, companyGeo]) {
			const lat = fields.find((f: any) => f.name === "lat" || f.name === "latitude");
			const lng = fields.find((f: any) => f.name === "lng" || f.name === "longitude");
			expect([lat.min, lat.max]).toEqual([44, 53]);
			expect([lng.min, lng.max]).toEqual([22, 41]);
		}
	});

	it("requires the price range and a web address for every profile link", () => {
		const fields = siteFile("company-info").fields;
		expect(fields.find((f: any) => f.name === "priceRange").required).not.toBe(false);
		const sameAs = fields.find((f: any) => f.name === "sameAs");
		expect(new RegExp(sameAs.field.pattern[0]).test("https://example.com/a")).toBe(true);
		expect(new RegExp(sameAs.field.pattern[0]).test("example.com")).toBe(false);
	});
});
