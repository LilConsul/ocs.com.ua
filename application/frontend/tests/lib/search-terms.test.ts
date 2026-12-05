import { describe, expect, it } from "bun:test";
import { cleanTerms, flatTerms, getSearchTerms } from "@/lib/search-terms";

describe("cleanTerms", () => {
	it("trims, drops empty entries and de-duplicates case-insensitively", () => {
		expect(cleanTerms(["", "  ", " чеквейєр ", "Чеквейєр", null])).toEqual(["чеквейєр"]);
	});

	it("drops entries equal to the excluded title", () => {
		expect(cleanTerms(["Кетчвейєри", "кетчвейер"], "кетчвейєри")).toEqual(["кетчвейер"]);
	});

	it("returns an empty list for null and undefined", () => {
		expect(cleanTerms(null)).toEqual([]);
		expect(cleanTerms(undefined)).toEqual([]);
	});
});

describe("getSearchTerms", () => {
	it("drops Russian terms already present in the main list", () => {
		expect(
			getSearchTerms({ searchTerms: ["чеквейєр"], searchTermsRu: ["чеквейєр", "чеквейер"] })
		).toEqual({ terms: ["чеквейєр"], termsRu: ["чеквейер"] });
	});

	it("returns empty lists for an empty source", () => {
		expect(getSearchTerms({})).toEqual({ terms: [], termsRu: [] });
	});

	it("excludes the title from both lists", () => {
		expect(
			getSearchTerms({ searchTerms: ["Ваги"], searchTermsRu: ["ваги", "весы"] }, "Ваги")
		).toEqual({ terms: [], termsRu: ["весы"] });
	});
});

describe("flatTerms", () => {
	it("joins both lists in order", () => {
		expect(flatTerms({ terms: ["a"], termsRu: ["b"] })).toEqual(["a", "b"]);
	});
});
