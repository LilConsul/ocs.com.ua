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
	it("no picture in src is lazy", () => {
		const offenders = files
			.filter((f) => /loading=\{?\s*["']lazy|"eager"\s*:\s*"lazy"/.test(f.text))
			.map((f) => f.path);
		expect(offenders).toEqual([]);
	});

	it("every picture states its loading or priority (the header logo aside)", () => {
		const offenders = files
			.filter((f) => pictureTags(f.text).some((tag) => !/loading=|\bpriority\b/.test(tag)))
			.map((f) => f.path);
		expect(offenders).toEqual(["components/Header.astro"]);
	});

	it("every eager picture that is not first-screen is low priority", () => {
		// A literal loading="eager" must come with a fetchpriority (high for a main picture)
		const offenders = files
			.flatMap((f) =>
				pictureTags(f.text)
					.filter((tag) => /loading="eager"/.test(tag) && !/fetchpriority=/.test(tag))
					.map(() => f.path)
			)
			.sort();
		expect(offenders).toEqual([]);
	});
});
