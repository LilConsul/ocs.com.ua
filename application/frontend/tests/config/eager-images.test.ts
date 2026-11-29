import { describe, expect, it } from "bun:test";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";

const SRC = join(import.meta.dir, "../../src");

function astroFiles(dir: string): string[] {
	return readdirSync(dir).flatMap((name) => {
		const path = join(dir, name);
		if (statSync(path).isDirectory()) return astroFiles(path);
		return path.endsWith(".astro") ? [path] : [];
	});
}

const files = astroFiles(SRC).map((path) => ({
	path: path.slice(SRC.length + 1).replaceAll("\\", "/"),
	text: readFileSync(path, "utf8"),
}));

/** Every `<Image ...>` and `<img ...>` opening tag in a file */
const pictureTags = (text: string) => text.match(/<(Image|img)\s[^>]*>/g) ?? [];

describe("picture loading", () => {
	it("no first-screen picture is low priority", () => {
		// Eager is for the first screen; every other picture is lazy and low priority, and
		// src/lib/eager-after-load.ts makes it eager once the page has loaded
		const offenders = files
			.filter((f) =>
				pictureTags(f.text).some(
					(tag) => /loading="eager"/.test(tag) && /fetchpriority="low"/.test(tag)
				)
			)
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("every lazy picture is low priority", () => {
		const offenders = files
			.filter((f) =>
				pictureTags(f.text).some(
					(tag) => /loading="lazy"/.test(tag) && !/fetchpriority="low"/.test(tag)
				)
			)
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("every picture states its loading or priority (the header logo aside)", () => {
		const offenders = files
			.filter((f) => pictureTags(f.text).some((tag) => !/loading=|\bpriority\b/.test(tag)))
			.map((f) => f.path);
		expect(offenders).toEqual(["components/Header.astro"]);
	});

	it("cards below the first row are lazy and low priority", () => {
		for (const name of [
			"components/catalogue/ProductCard.astro",
			"components/wiki/WikiCard.astro",
		]) {
			const text = files.find((f) => f.path === name)?.text ?? "";
			expect(text).toContain('loading={eager ? "eager" : "lazy"}');
			expect(text).toContain('fetchpriority={eager ? (index === 0 ? "high" : undefined) : "low"}');
		}
	});
});
