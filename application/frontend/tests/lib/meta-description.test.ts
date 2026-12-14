import { describe, expect, it } from "bun:test";
import { META_DESCRIPTION_MAX, toMetaDescription } from "@/lib/meta-description";

describe("toMetaDescription", () => {
	it("keeps a short description as it is, with whitespace collapsed", () => {
		expect(toMetaDescription("  Dynamic\n checkweigher  for food. ")).toBe(
			"Dynamic checkweigher for food."
		);
	});

	it("cuts a long description after the last whole sentence that fits", () => {
		const first =
			"HC-A-MD combines a dynamic checkweigher with a metal detector in one compact line.";
		const second = "It rejects packs with metal at up to 300 packs a minute.";
		const third = "Both units share one touch screen and one reject system.";
		const result = toMetaDescription(`${first} ${second} ${third}`);
		expect(result).toBe(`${first} ${second}`);
		expect(result.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
	});

	it("cuts at a word and adds an ellipsis when the first sentence is too long", () => {
		const text = `${"Контрольні динамічні ваги з металодетектором ".repeat(6)}для харчових ліній.`;
		const result = toMetaDescription(text);
		expect(result.endsWith("…")).toBe(true);
		expect(result.length).toBeLessThanOrEqual(META_DESCRIPTION_MAX);
		expect(text.startsWith(result.slice(0, -1))).toBe(true);
	});

	it("does not cut to a sentence so short that most of the space is lost", () => {
		const text = `Short one. ${"word ".repeat(60)}`;
		const result = toMetaDescription(text);
		expect(result.endsWith("…")).toBe(true);
		expect(result.length).toBeGreaterThan(100);
	});
});
