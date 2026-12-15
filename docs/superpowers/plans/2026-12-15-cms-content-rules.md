# CMS content rules Implementation Plan

> **For agentic workers:** REQUIRED SUB-SKILL: Use skills:subagent-driven-development (recommended) or skills:executing-plans to implement this plan task-by-task. Steps use checkbox (`- [ ]`) syntax for tracking.

**Goal:** Nothing the CMS lets an editor save or publish can fail `bun test`.

**Architecture:** One pure module (`src/cms/content-rules.ts`) holds the content rules. A thin Decap listener applies them on `preSave` and `prePublish`; the tests apply the same functions to the real files. Tests that pin editable values are made value-independent, and reference-hygiene checks move from `bun test` to a non-failing report script.

**Tech Stack:** Bun test, Decap CMS event listeners, Immutable.js, Biome, `yaml`.

Spec: `docs/superpowers/specs/2026-12-15-cms-content-rules-design.md`. All commands run in `application/frontend`.

______________________________________________________________________

## File structure

- Create `src/cms/content-rules.ts`: pure rule functions. No Decap or Astro imports.
- Create `tests/cms/content-rules.test.ts`: unit tests for the rules.
- Create `src/cms/content-rules-listener.ts` (replaces `src/cms/required-titles.ts`): Decap adapter.
- Create `tests/cms/content-rules-listener.test.ts` (replaces `tests/cms/required-titles.test.ts`).
- Modify `src/cms/index.ts`: register the renamed listeners.
- Modify `src/pages/admin/_config.template.yml`: required descriptions, lat/lng limits, required `priceRange`, URL pattern on `sameAs`.
- Create `scripts/check-content.mjs`: non-failing report of dangling references.
- Modify `tests/data/integrity.test.ts`, `tests/data/legacy-redirects.test.ts`, `tests/lib/llms.test.ts`, `tests/pages/about.test.ts`, `tests/lib/about/partners-data.test.ts`, `tests/lib/about/geocoding.test.ts`.
- Modify `package.json` (script `check:content`) and `.github/workflows/ci.yml` (run it).
- Modify `src/content/wiki/faster-than-the-eye.en.md`: English body (needs the owner's text).

______________________________________________________________________

### Task 1: Content rules module

**Files:**

- Create: `src/cms/content-rules.ts`

- Test: `tests/cms/content-rules.test.ts`

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "bun:test";
import { cityProblems, entryProblems, taxonomyProblems } from "@/cms/content-rules";

const full = { title: "T", description: "D", body: "B" };

describe("entryProblems", () => {
	it("passes a complete equipment entry", () => {
		expect(entryProblems("equipment", { ua: full, en: full })).toEqual([]);
	});

	it("does not require a body for equipment", () => {
		expect(
			entryProblems("equipment", { ua: full, en: { title: "T", description: "D" } })
		).toEqual([]);
	});

	it("reports an empty EN description", () => {
		expect(entryProblems("equipment", { ua: full, en: { title: "T" } })).toEqual([
			"Description is empty in EN",
		]);
	});

	it("treats whitespace as empty and reports every language", () => {
		expect(
			entryProblems("equipment", { ua: { ...full, title: " " }, en: { ...full, title: "" } })
		).toEqual(["Title is empty in UA, EN"]);
	});

	it("reports a missing EN locale for every field", () => {
		expect(entryProblems("equipment", { ua: full, en: undefined })).toEqual([
			"Title is empty in EN",
			"Description is empty in EN",
		]);
	});

	it("requires a wiki body in both languages", () => {
		expect(entryProblems("wiki", { ua: full, en: { title: "T", description: "D" } })).toEqual([
			"Body is empty in EN",
		]);
	});

	it("ignores other collections", () => {
		expect(entryProblems("site-data", { ua: undefined, en: undefined })).toEqual([]);
	});
});

describe("taxonomyProblems", () => {
	const item = (title: string, slug = "") => ({ slug, title, description: `About ${title}` });

	it("passes matching lists", () => {
		expect(
			taxonomyProblems("Category", { ua: [item("А", "a")], en: [item("A", "a")] })
		).toEqual([]);
	});

	it("reports different item counts", () => {
		expect(taxonomyProblems("Category", { ua: [item("А")], en: [] })[0]).toContain(
			"UA has 1 items, EN has 0"
		);
	});

	it("reports an empty title or description in either language", () => {
		const problems = taxonomyProblems("Industry", {
			ua: [{ slug: "a", title: "А", description: " " }],
			en: [{ slug: "a", title: "", description: "d" }],
		});
		expect(problems).toContain("Industry 1 (UA): description is empty");
		expect(problems).toContain("Industry 1 (EN): title is empty");
	});

	it("reports two items that would get the same URL name", () => {
		const problems = taxonomyProblems("Category", {
			ua: [item("А"), item("Б")],
			en: [item("Scales"), item("Scales")],
		});
		expect(problems.join(" ")).toContain('same URL name "scales"');
	});

	it("uses an existing slug before the title", () => {
		expect(
			taxonomyProblems("Category", {
				ua: [item("А", "x"), item("Б", "y")],
				en: [item("Scales", "x"), item("Scales", "y")],
			})
		).toEqual([]);
	});
});

describe("cityProblems", () => {
	it("passes unique English names", () => {
		expect(cityProblems([{ name: { en: "Kyiv" } }, { name: { en: "Lviv" } }])).toEqual([]);
	});

	it("reports a duplicate English name", () => {
		expect(cityProblems([{ name: { en: "Kyiv" } }, { name: { en: " Kyiv " } }])).toEqual([
			'City name "Kyiv" is used twice; partners pick a city by its English name',
		]);
	});
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `bun test tests/cms/content-rules.test.ts`
Expected: FAIL, cannot find module `@/cms/content-rules`.

- [ ] **Step 3: Write the module**

```ts
import { slugify } from "./slugify";

export type Locale = "ua" | "en";
export const LOCALES: Locale[] = ["ua", "en"];

type Fields = Record<string, unknown> | undefined;

// Fields that are `required` and `i18n: true` in the CMS config, per collection.
// Decap validates `required` only for the open locale tab, so these are checked here for both.
export const REQUIRED_FIELDS: Record<string, string[]> = {
	equipment: ["title", "description"],
	wiki: ["title", "description", "body"],
};

const blank = (value: unknown) => !String(value ?? "").trim();
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Problems of one equipment or wiki entry. `data` holds the fields of each locale. */
export function entryProblems(collection: string, data: Record<Locale, Fields>): string[] {
	return (REQUIRED_FIELDS[collection] ?? []).flatMap((field) => {
		const missing = LOCALES.filter((locale) => blank(data[locale]?.[field]));
		return missing.length
			? [`${cap(field)} is empty in ${missing.map((l) => l.toUpperCase()).join(", ")}`]
			: [];
	});
}

export interface TaxonomyItem {
	slug?: unknown;
	title?: unknown;
	description?: unknown;
}

/** Problems of the category or industry list (both languages live in one JSON file). */
export function taxonomyProblems(
	label: string,
	items: Record<Locale, TaxonomyItem[] | undefined>
): string[] {
	const problems: string[] = [];
	const ua = items.ua ?? [];
	const en = items.en ?? [];
	if (ua.length !== en.length) {
		problems.push(`${label}: UA has ${ua.length} items, EN has ${en.length}`);
	}
	for (const locale of LOCALES) {
		(items[locale] ?? []).forEach((item, index) => {
			for (const field of ["title", "description"] as const) {
				if (blank(item[field])) {
					problems.push(`${label} ${index + 1} (${locale.toUpperCase()}): ${field} is empty`);
				}
			}
		});
	}
	// The slug is the URL name: an existing one, else made from the EN title (see category-slugs.ts)
	const slugs = en.map((item) => String(item.slug ?? "").trim() || slugify(item.title));
	const twice = [...new Set(slugs.filter((slug, i) => slug && slugs.indexOf(slug) !== i))];
	if (twice.length) {
		problems.push(
			`${label}: two items would get the same URL name "${twice.join('", "')}"; give them different English titles`
		);
	}
	return problems;
}

/** Partners pick a city by its English name, so two cities must not share it. */
export function cityProblems(cities: { name?: { en?: unknown } }[]): string[] {
	const names = cities.map((city) => String(city.name?.en ?? "").trim());
	const twice = [...new Set(names.filter((name, i) => name && names.indexOf(name) !== i))];
	return twice.map(
		(name) => `City name "${name}" is used twice; partners pick a city by its English name`
	);
}
```

- [ ] **Step 4: Run it, expect pass**

Run: `bun test tests/cms/content-rules.test.ts`
Expected: PASS, 12 tests.

- [ ] **Step 5: Commit**

```bash
git add src/cms/content-rules.ts tests/cms/content-rules.test.ts
git commit -m "feat(cms): add shared content rules"
```

______________________________________________________________________

### Task 2: Decap listener uses the shared rules

**Files:**

- Create: `src/cms/content-rules-listener.ts`, `tests/cms/content-rules-listener.test.ts`
- Delete: `src/cms/required-titles.ts`, `tests/cms/required-titles.test.ts`
- Modify: `src/cms/index.ts:5,20-21`

The entry shapes are the ones Decap passes: for `equipment` and `wiki` the UA data is `entry.data` and the EN data is `entry.i18n.en.data`. For the two category files the existing `category-slugs.ts` shows both languages under `data.ua.<key>` and `data.en.<key>` (or the EN list at `data.<key>`), so the adapter reads those paths. For the city file the list is `data.cities`.

- [ ] **Step 1: Write the failing test**

```ts
import { describe, expect, it } from "bun:test";
import { fromJS } from "immutable";
import { contentRulesListener, contentRulesPublishListener } from "@/cms/content-rules-listener";

const run = (entry: unknown) =>
	(contentRulesListener.handler as any)({ entry: fromJS(entry) });

const full = { title: "T", description: "D", body: "B" };

describe("contentRulesListener", () => {
	it("runs on preSave and prePublish", () => {
		expect(contentRulesListener.name).toBe("preSave");
		expect(contentRulesPublishListener.name).toBe("prePublish");
	});

	it("passes a complete equipment entry", () => {
		expect(run({ collection: "equipment", data: full, i18n: { en: { data: full } } })).toBeUndefined();
	});

	it("rejects an EN description left empty, naming the field and the language", () => {
		expect(() =>
			run({
				collection: "equipment",
				data: full,
				i18n: { en: { data: { title: "T" } } },
			})
		).toThrow(/Description is empty in EN/);
	});

	it("reports every problem in one message", () => {
		expect(() => run({ collection: "wiki", data: full, i18n: undefined })).toThrow(
			/Title is empty in EN; Description is empty in EN; Body is empty in EN/
		);
	});

	it("also stops a stale draft when it is published", () => {
		expect(() =>
			(contentRulesPublishListener.handler as any)({
				entry: fromJS({ collection: "equipment", data: full, i18n: undefined }),
			})
		).toThrow(/EN/);
	});

	it("checks category and industry lists", () => {
		const cat = (title: string) => ({ slug: "", title, description: "d" });
		expect(() =>
			run({
				collection: "equipment-categories",
				slug: "equipment-types",
				data: { ua: { categories: [cat("А")] }, en: { categories: [] } },
			})
		).toThrow(/UA has 1 items, EN has 0/);
	});

	it("checks the city list for duplicate English names", () => {
		expect(() =>
			run({
				collection: "site-data",
				slug: "city-list",
				data: { cities: [{ name: { en: "Kyiv" } }, { name: { en: "Kyiv" } }] },
			})
		).toThrow(/used twice/);
	});

	it("ignores other collections and other site-data files", () => {
		expect(run({ collection: "site-data", slug: "company-info", data: {} })).toBeUndefined();
		expect(run({ collection: "unknown", data: {} })).toBeUndefined();
	});
});
```

- [ ] **Step 2: Run it, expect failure**

Run: `bun test tests/cms/content-rules-listener.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Write the adapter**

```ts
import type CMS from "decap-cms-app";
import {
	cityProblems,
	entryProblems,
	type Locale,
	type TaxonomyItem,
	taxonomyProblems,
} from "./content-rules";

type Listener = Parameters<typeof CMS.registerEventListener>[0];

// Minimal structural view of the Immutable.js entry Decap passes (getIn() is typed `unknown`)
interface Entry {
	get(key: string): unknown;
	getIn(path: (string | number)[]): unknown;
}
interface Plain {
	toJS(): unknown;
}

const plain = <T>(value: unknown): T | undefined =>
	value && typeof (value as Plain).toJS === "function" ? ((value as Plain).toJS() as T) : undefined;

// Default locale first: its data lives in `data`, the others in `i18n.<locale>.data`
const localeData = (e: Entry, locale: Locale) =>
	plain<Record<string, unknown>>(e.getIn(locale === "ua" ? ["data"] : ["i18n", locale, "data"]));

// Category and industry files keep both languages in one file: <locale>.<key>, or <key> for EN
const listOf = (e: Entry, locale: Locale, key: string) =>
	plain<TaxonomyItem[]>(e.getIn(["data", locale, key])) ??
	plain<TaxonomyItem[]>(locale === "en" ? e.getIn(["data", key]) : undefined);

const TAXONOMY = [
	{ key: "categories", label: "Category" },
	{ key: "industries", label: "Industry" },
];

function problemsOf(e: Entry): string[] {
	const collection = e.get("collection") as string;
	if (collection === "equipment" || collection === "wiki") {
		return entryProblems(collection, { ua: localeData(e, "ua"), en: localeData(e, "en") });
	}
	if (collection === "equipment-categories") {
		return TAXONOMY.flatMap(({ key, label }) => {
			const ua = listOf(e, "ua", key);
			const en = listOf(e, "en", key);
			return ua || en ? taxonomyProblems(label, { ua, en }) : [];
		});
	}
	if (collection === "site-data" && e.get("slug") === "city-list") {
		return cityProblems(plain<{ name?: { en?: unknown } }[]>(e.getIn(["data", "cities"])) ?? []);
	}
	return [];
}

const handler: Listener["handler"] = ({ entry }) => {
	const problems = problemsOf(entry as unknown as Entry);
	if (problems.length) {
		throw new Error(
			`Cannot save: ${problems.join("; ")}. Fill the missing text in every language (switch the language in "Writing in" at the top of the editor).`
		);
	}
};

/**
 * Blocks saving content that would fail the tests.
 *
 * Decap validates `required` only for the locale tab that is open, so an entry saved from the
 * UA tab can reach main with an empty EN field. These rules check every language.
 */
export const contentRulesListener: Listener = { name: "preSave", handler };

/**
 * The same check when a draft is published (merged). A browser tab opened before this check
 * shipped still runs the old code and saves a draft without it; this stops that draft.
 */
export const contentRulesPublishListener: Listener = { name: "prePublish", handler };
```

- [ ] **Step 4: Register it, delete the old files**

In `src/cms/index.ts` replace the import and the two `registerEventListener` lines:

```ts
import { contentRulesListener, contentRulesPublishListener } from "./content-rules-listener";
...
CMS.registerEventListener(contentRulesListener);
CMS.registerEventListener(contentRulesPublishListener);
```

Run: `git rm src/cms/required-titles.ts tests/cms/required-titles.test.ts`

- [ ] **Step 5: Run, expect pass**

Run: `bun test tests/cms; bun run check:fix; bun run ci`
Expected: all pass, Biome clean.

- [ ] **Step 6: Commit**

```bash
git add -A src/cms tests/cms
git commit -m "feat(cms): check content rules for every language on save and publish"
```

______________________________________________________________________

### Task 3: CMS config enforces what the tests assume

**Files:**

- Modify: `src/pages/admin/_config.template.yml`

- Test: `tests/data/integrity.test.ts` (new `describe("cms config enforces content rules")` at the end)

- [ ] **Step 1: Write the failing test** (add `import { REQUIRED_FIELDS } from "@/cms/content-rules";` with the other imports at the top of `tests/data/integrity.test.ts`, and the `describe` below at the end of the file)

```ts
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
```

- [ ] **Step 2: Run, expect failure**

Run: `bun test tests/data/integrity.test.ts -t "cms config enforces"`
Expected: FAIL on the description, coordinates, price range and profile link checks.

- [ ] **Step 3: Edit `_config.template.yml`**

1. Category `description` (about line 338) and industry `description` (about line 372): change `required: false` to `required: true`.
1. City `lat` and `lng` (about lines 295-296): add `min: 44, max: 53` and `min: 22, max: 41`.
1. Company `latitude` and `longitude` (about lines 149-150): add the same `min` and `max`.
1. `priceRange` (about line 151): remove `required: false`.
1. `sameAs` item field (about line 157-160): add `pattern: ['^https?://\S+$', "Must start with http:// or https://"]`.

- [ ] **Step 4: Run, expect pass**

Run: `bun test tests/data/integrity.test.ts; bun run ci`
Expected: PASS.

- [ ] **Step 5: Commit**

```bash
git add src/pages/admin/_config.template.yml tests/data/integrity.test.ts
git commit -m "feat(cms): require descriptions and limit coordinates in the editor"
```

______________________________________________________________________

### Task 4: Run the shared rules over the real content

**Files:** Modify `tests/data/integrity.test.ts`.

- [ ] **Step 1: Replace the duplicated checks.** In `describe("equipment content")` delete `gives every product a description`. In `describe("wiki content")` delete `gives every article a description`. Add one test per area, using the same functions the CMS uses:

```ts
it("passes the shared CMS rules for every product (both languages)", () => {
	const problems = files
		.filter((f) => f.endsWith(".ua.md") && !f.split("/")[1].startsWith("_"))
		.flatMap((f) =>
			entryProblems("equipment", {
				ua: frontmatter(f),
				en: frontmatter(f.replace(".ua.md", ".en.md")),
			}).map((p) => `${f}: ${p}`)
		);
	expect(problems).toEqual([]);
});
```

For wiki, read `{ ...frontmatter, body }` where `body` is the text after the closing `---`, for both languages, and call `entryProblems("wiki", ...)`. Add `taxonomyProblems("Category", { ua: equipmentTypes.ua.categories, en: equipmentTypes.en.categories })`, the same for industries, and `cityProblems(cityData.cities)`; each `toEqual([])`.

- [ ] **Step 2: Run.** `bun test tests/data/integrity.test.ts`
  Expected: everything passes except the wiki rule, which fails on `faster-than-the-eye.en.md` (empty body). That failure is intended and is fixed in Task 7.

- [ ] **Step 3: Commit** `test(cms): run the shared content rules over the real content`.

______________________________________________________________________

### Task 5: Tests that must not fail on an editor's change

**Files:** the six test files named below.

Each step: edit, then `bun test <file>`; all pass.

- [ ] **`tests/data/integrity.test.ts`**
  - Delete: `has at least one product for every listed industry (read from ua files)`; `covers every category except catchweigher`; `offers only equipment slugs that exist, plus the form-only spare parts`; `points to files that exist when path is non-empty` (the CMS text says a missing authorization file is left out); `has wipotec and mesutronic string keys`.
  - Delete the four exact-name assertions in `has localized company names` (keep the non-empty ones).
  - Delete the three `search terms` tests that need terms for named categories (`withProducts`); keep `keeps every list at 15 entries or fewer` and the CMS cap test.
  - Delete the reference tests that the build already tolerates (it skips or filters them and logs a warning): `tags products only with industries listed in industries.json`, `references only gallery images that exist in src/assets`, `references only cover images that exist in src/assets`, `links articles only to equipment categories that exist`, `only references cities that exist in city-coordinates.json`, `references only logos that exist in src/assets`. Their checks move to Task 6.
- [ ] **`tests/data/legacy-redirects.test.ts`**: delete `send every old address to a page that exists` and the now unused helper `ukrainianPages` and its imports (check moves to Task 6). Keep the rest.
- [ ] **`tests/lib/llms.test.ts`**:
  - `industry Markdown copy`: take `food` as `getIndustriesForLocale("ua")[0]` and give the `equipment` fixture `industries: [food.slug]`; build the empty industry as `{ ...food, slug: "no-products" }`; replace the literal `food-beverage` in URLs with `food.slug`; for the EN case use `getIndustriesForLocale("en")[0]`.
  - `contact` test: read the expected person, phone, email, city and `sameAs[0]` from `@/data/company.json` instead of literals.
- [ ] **`tests/pages/about.test.ts`**: replace the fixed totals (`> 150`, `> 50`) with `stats.total === md + cw + tqs`; replace the four named city hubs with: every hub id exists in `city-coordinates.json`.
- [ ] **`tests/lib/about/partners-data.test.ts`**: replace Kyiv, Vinnytsia and Roshen with a small local `PartnersData` fixture that uses `cityData.cities[0].name.en` as its city; replace `> 100` with a comparison against the fixture totals.
- [ ] **`tests/lib/about/geocoding.test.ts`**: use `cityData.cities[0]` for the known city (assert lat, lng and both names equal the file's values); keep the unknown-city case.
- [ ] **Commit** `test: stop pinning editable content in unit tests`.

______________________________________________________________________

### Task 6: Non-failing content report

**Files:**

- Create: `scripts/check-content.mjs`, `tests/scripts/check-content.test.ts`
- Modify: `package.json` (`"check:content": "node scripts/check-content.mjs"`), `.github/workflows/ci.yml` (step after Unit Tests)

It reports exactly what Task 5 stops failing on. It always exits 0.

- [ ] **Step 1: Write the failing test** (`tests/scripts/check-content.test.ts`)

```ts
import { afterAll, describe, expect, it } from "bun:test";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { findContentWarnings } from "../../scripts/check-content.mjs";

const roots: string[] = [];
function fixture(extra: { gallery?: string[]; city?: string } = {}) {
	const root = mkdtempSync(join(tmpdir(), "content-"));
	roots.push(root);
	const put = (path: string, text: string) => {
		mkdirSync(dirname(join(root, path)), { recursive: true });
		writeFileSync(join(root, path), text);
	};
	const cats = { categories: [{ slug: "checkweigher" }] };
	put("src/data/equipment-types.json", JSON.stringify({ ua: cats, en: cats }));
	put("src/data/industries.json", JSON.stringify({ ua: { industries: [{ slug: "food" }, { slug: "empty" }] } }));
	put("src/data/city-coordinates.json", JSON.stringify({ cities: [{ name: { en: "Kyiv" } }] }));
	put("src/data/partners.json", JSON.stringify({ food: [{ name: { en: "A" }, adres: [extra.city ?? "Kyiv"] }], household: [], pharma: [] }));
	put("src/data/documents.json", JSON.stringify({}));
	put("src/data/legacy-redirects.json", JSON.stringify({ redirects: [] }));
	const gallery = (extra.gallery ?? []).map((g) => `  - ${g}`).join("\n");
	put(
		"src/content/equipment/checkweigher/a.ua.md",
		`---\ntitle: A\nindustries:\n  - food\ngallery:\n${gallery}\n---\n`
	);
	return root;
}

afterAll(() => {
	for (const root of roots) rmSync(root, { recursive: true, force: true });
});

describe("findContentWarnings", () => {
	it("says nothing about consistent content", () => {
		const root = fixture();
		expect(findContentWarnings(root).filter((w) => !w.includes("empty"))).toEqual([]);
	});

	it("reports an industry with no product", () => {
		expect(findContentWarnings(fixture()).join("\n")).toContain('Industry "empty" has no product');
	});

	it("reports a missing gallery image and an unknown city", () => {
		const text = findContentWarnings(
			fixture({ gallery: ["/assets/equipment/gone.webp"], city: "Nowhere" })
		).join("\n");
		expect(text).toContain("/assets/equipment/gone.webp");
		expect(text).toContain('City "Nowhere"');
	});
});
```

- [ ] **Step 2: Run, expect failure**

Run: `bun test tests/scripts/check-content.test.ts`
Expected: FAIL, module not found.

- [ ] **Step 3: Write the script**

```js
#!/usr/bin/env node
/**
 * Prints warnings for content that points at something that no longer exists (a deleted
 * image, city, industry, product or page). The site builds fine without it: the build skips or
 * filters such a reference. So this only reports and always exits 0; it never fails CI.
 *
 * Usage: node scripts/check-content.mjs
 */

import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parse } from "yaml";

const json = (root, path) => JSON.parse(readFileSync(join(root, path), "utf8"));

function walk(dir) {
	if (!existsSync(dir)) return [];
	return readdirSync(dir, { withFileTypes: true }).flatMap((d) =>
		d.isDirectory() ? walk(join(dir, d.name)) : [join(dir, d.name)]
	);
}

function frontmatter(file) {
	const match = readFileSync(file, "utf8").match(/^---\r?\n([\s\S]*?)\r?\n---/);
	return (match && parse(match[1])) || {};
}

/** @param {string} root the frontend folder; returns one warning per problem */
export function findContentWarnings(root) {
	const warnings = [];
	const missingAsset = (path) => !existsSync(join(root, "src", decodeURIComponent(path)));
	const categories = json(root, "src/data/equipment-types.json").ua.categories.map((c) => c.slug);
	const industries = json(root, "src/data/industries.json").ua.industries.map((i) => i.slug);
	const cities = json(root, "src/data/city-coordinates.json").cities.map((c) => c.name.en);
	const partners = json(root, "src/data/partners.json");
	const documents = json(root, "src/data/documents.json");
	const redirects = json(root, "src/data/legacy-redirects.json").redirects;

	const productDir = join(root, "src/content/equipment");
	const products = walk(productDir)
		.filter((f) => /\.ua\.md$/.test(f) && !/[\\/]_/.test(f))
		.map((file) => ({
			file,
			category: file.slice(productDir.length + 1).split(/[\\/]/)[0],
			slug: file.replace(/^.*[\\/]/, "").replace(/\.ua\.md$/, ""),
			data: frontmatter(file),
		}));
	const used = new Set();
	for (const { category, slug, data } of products) {
		const name = `${category}/${slug}`;
		if (!categories.includes(category)) warnings.push(`Product ${name}: category folder is not a known category`);
		for (const industry of data.industries ?? []) {
			used.add(industry);
			if (!industries.includes(industry)) warnings.push(`Product ${name}: unknown industry "${industry}"`);
		}
		for (const image of data.gallery ?? []) {
			if (missingAsset(image)) warnings.push(`Product ${name}: gallery image ${image} is missing`);
		}
	}
	for (const industry of industries) {
		if (!used.has(industry)) warnings.push(`Industry "${industry}" has no product`);
	}

	const wikiDir = join(root, "src/content/wiki");
	const articles = walk(wikiDir).filter((f) => /\.ua\.md$/.test(f));
	for (const file of articles) {
		const data = frontmatter(file);
		const name = file.replace(/^.*[\\/]/, "").replace(/\.ua\.md$/, "");
		if (data.coverImage && missingAsset(data.coverImage)) {
			warnings.push(`Article ${name}: cover image ${data.coverImage} is missing`);
		}
		for (const category of data.equipmentCategories ?? []) {
			if (!categories.includes(category)) warnings.push(`Article ${name}: unknown category "${category}"`);
		}
	}

	for (const [sector, list] of Object.entries(partners)) {
		for (const partner of list) {
			for (const city of partner.adres ?? []) {
				if (!cities.includes(city)) warnings.push(`City "${city}" (${sector}/${partner.name.en}) is not in the city list`);
			}
			if (partner.logo && missingAsset(partner.logo)) {
				warnings.push(`Partner ${partner.name.en}: logo ${partner.logo} is missing`);
			}
		}
	}

	for (const path of Object.values(documents)) {
		if (path && !existsSync(join(root, "public", path))) warnings.push(`Authorization file ${path} is missing`);
	}

	const pages = new Set(["/ua/", "/ua/about/", "/ua/contact/", "/ua/privacy/", "/ua/terms/", "/ua/wiki/"]);
	for (const slug of categories) pages.add(`/ua/catalogue/equipment/${slug}/`);
	for (const { category, slug } of products) pages.add(`/ua/catalogue/equipment/${category}/${slug}/`);
	for (const slug of industries) pages.add(`/ua/catalogue/industry/${slug}/`);
	for (const file of articles) pages.add(`/ua/wiki/${file.replace(/^.*[\\/]/, "").replace(/\.ua\.md$/, "")}/`);
	for (const { from, to } of redirects) {
		if (!pages.has(to)) warnings.push(`Old address ${from} redirects to ${to}, which does not exist`);
	}

	const options = join(root, "src/lib/contact/options.ts");
	if (existsSync(options)) {
		const block = readFileSync(options, "utf8").match(/EQUIPMENT_SLUGS = \[([\s\S]*?)\]/)?.[1] ?? "";
		const offered = [...block.matchAll(/"([^"]+)"/g)].map((m) => m[1]);
		for (const slug of categories.filter((s) => s !== "catchweigher")) {
			if (!offered.includes(slug)) warnings.push(`Category "${slug}" is missing from the contact form list (src/lib/contact/options.ts)`);
		}
	}
	return warnings;
}

if (process.argv[1] && fileURLToPath(import.meta.url) === process.argv[1]) {
	const root = join(dirname(fileURLToPath(import.meta.url)), "..");
	const warnings = findContentWarnings(root);
	const ci = process.env.GITHUB_ACTIONS === "true";
	for (const w of warnings) console.log(ci ? `::warning::${w}` : `warning: ${w}`);
	console.log(warnings.length ? `${warnings.length} content warning(s)` : "Content references are consistent");
}
```

- [ ] **Step 4: Run, expect pass**

Run: `bun test tests/scripts/check-content.test.ts; bun run check:content`
Expected: tests PASS; the real run prints warnings or "consistent" and exits 0.

- [ ] **Step 5: Wire it up.** Add the `check:content` script to `package.json`, then in `ci.yml` after the Unit Tests step:

```yaml
      - name: "[FE] Content report (warnings only)"
        run: bun run check:content
```

- [ ] **Step 6: Commit** `feat(ci): report dangling content references without failing`.

______________________________________________________________________

### Task 7: English body for the wiki article (needs the owner)

**Files:** Modify `src/content/wiki/faster-than-the-eye.en.md`.

- [ ] **Step 1:** Get the English text from the owner (it must be a real translation of `faster-than-the-eye.ua.md`; do not write it from the Ukrainian by guesswork).
- [ ] **Step 2:** Append it after the frontmatter. Run `bun run remark:write`.
- [ ] **Step 3:** Run `bun test`. Expected: all pass, including the wiki rule from Task 4.
- [ ] **Step 4: Commit** `content(wiki): add the English text of faster-than-the-eye`.

______________________________________________________________________

### Final verification

- [ ] `bun run ci; bun run remark:check; bun test; bun run check:content`
- [ ] `uv run application/infra/scripts/check-images.py`, then in `application/infra`: `uv run pytest tests/ -q`
- [ ] Update `docs/info/development.md` (CMS section) with one paragraph: the CMS checks every language on save and publish, and `check:content` reports dangling references.
