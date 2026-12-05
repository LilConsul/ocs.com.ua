import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "../../src");
const read = (path: string) => readFileSync(join(SRC, path), "utf8");

const categoryPage = read("pages/[lang]/catalogue/equipment/[category]/index.astro");
const productPage = read("pages/[lang]/catalogue/equipment/[category]/[slug].astro");
const component = read("components/catalogue/SearchTerms.astro");

describe("search terms line: wiring", () => {
	for (const [name, source] of [
		["category page", categoryPage],
		["product page", productPage],
	] as const) {
		it(`${name} imports and renders SearchTerms`, () => {
			expect(source).toContain(
				'import SearchTerms from "@/components/catalogue/SearchTerms.astro"'
			);
			expect(source).toContain("<SearchTerms");
		});
	}

	it("category page passes the terms to createPageGraph keywords", () => {
		expect(categoryPage).toMatch(/const pageKeywords = \[[\s\S]*?\.\.\.searchTerms/);
		expect(categoryPage).toMatch(/createPageGraph\(\{[\s\S]*?keywords: pageKeywords/);
	});

	it("product page passes the terms to createPageGraph keywords, not alternateName", () => {
		expect(productPage).toMatch(/createPageGraph\(\{[\s\S]*?keywords: searchTerms\.join/);
		expect(productPage).not.toContain("alternateName:");
	});
});

describe("search terms line: component", () => {
	it("is real visible text, tags each term's language and is styled small and muted", () => {
		expect(component).toContain("termLang(term)");
		expect(component).toContain("lang={item.lang}");
		expect(component).toContain("text-xs");
		expect(component).toContain("text-muted-foreground");
		expect(component).toContain('_("Also searched as")');
	});

	it("never hides the text", () => {
		expect(component).not.toMatch(/\bhidden\b/);
		expect(component).not.toMatch(/\bsr-only\b/);
		expect(component).not.toMatch(/display:\s*none/);
	});
});
