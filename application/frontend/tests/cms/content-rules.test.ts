import { describe, expect, it } from "bun:test";
import { cityProblems, entryProblems, taxonomyProblems } from "@/cms/content-rules";

const full = { title: "T", description: "D", body: "B" };

describe("entryProblems", () => {
	it("passes a complete equipment entry", () => {
		expect(entryProblems("equipment", { ua: full, en: full })).toEqual([]);
	});

	it("does not require a body for equipment", () => {
		expect(entryProblems("equipment", { ua: full, en: { title: "T", description: "D" } })).toEqual(
			[]
		);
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
		expect(taxonomyProblems("Category", { ua: [item("А", "a")], en: [item("A", "a")] })).toEqual(
			[]
		);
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
