import { describe, expect, it } from "bun:test";
import { readFileSync } from "node:fs";
import { join } from "node:path";

const src = (path: string) => readFileSync(join(import.meta.dir, "../../src", path), "utf8");

describe("anchor scrolling on long documents", () => {
	const css = src("styles/global.css");

	it("scrolls smoothly to anchors on wiki articles and legal pages", () => {
		const rule = css.match(/html:has\(([^)]*)\)\s*\{\s*scroll-behavior: smooth;/);
		expect(rule?.[1]).toContain(".wiki-content");
		expect(rule?.[1]).toContain(".legal-content");
	});

	it("stops legal sections below the fixed header and the dev notice banner", () => {
		expect(src("components/legal/LegalDocumentView.astro")).toContain("legal-content");
		expect(css).toMatch(
			/\.legal-content > li > section \{\s*scroll-margin-top: calc\(7rem \+ var\(--banner-h, 0px\)\);/
		);
		expect(src("components/legal/LegalSectionCard.astro")).not.toContain("scroll-mt-");
	});
});
