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
	put(
		"src/data/industries.json",
		JSON.stringify({ ua: { industries: [{ slug: "food" }, { slug: "empty" }] } })
	);
	put("src/data/city-coordinates.json", JSON.stringify({ cities: [{ name: { en: "Kyiv" } }] }));
	put(
		"src/data/partners.json",
		JSON.stringify({
			food: [{ name: { en: "A" }, adres: [extra.city ?? "Kyiv"] }],
			household: [],
			pharma: [],
		})
	);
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
