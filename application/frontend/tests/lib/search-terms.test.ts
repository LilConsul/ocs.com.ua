import { describe, expect, it } from "bun:test";
import { cleanTerms, getSearchTerms, termLang } from "@/lib/search-terms";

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
	it("cleans the list and excludes the title", () => {
		expect(getSearchTerms({ searchTerms: ["Ваги", "весы", " весы "] }, "Ваги")).toEqual(["весы"]);
	});

	it("returns an empty list for an empty source", () => {
		expect(getSearchTerms({})).toEqual([]);
		expect(getSearchTerms({ searchTerms: null })).toEqual([]);
	});
});

describe("termLang", () => {
	it.each([
		["контрольно-динамические весы", "ru"],
		["чеквейер", "ru"],
		["кетчвейер", "ru"],
		["конвейерные весы для посылок", "ru"],
		["металлосепаратор", "ru"],
		["металлодетектор", "ru"],
		["HC-A купить", "ru"],
		["маркировка лекарств", "ru"],
		["сериализация", "ru"],
		["горловой металлодетектор", "ru"],
	])("detects Russian: %s", (term, lang) => {
		expect(termLang(term)).toBe(lang);
	});

	it.each([
		["чеквейєр", "uk"],
		["купити контрольні ваги в Україні", "uk"],
		["промисловий металодетектор", "uk"],
		["металосепаратор", "uk"],
		["горловий металодетектор", "uk"],
		["маркування Data Matrix", "uk"],
		["HC-A ціна", "uk"],
		["п'ять", "uk"],
	])("detects Ukrainian: %s", (term, lang) => {
		expect(termLang(term)).toBe(lang);
	});

	it("leaves Latin-only terms without a language", () => {
		expect(termLang("WIPOTEC HC-A")).toBeNull();
		expect(termLang("checkweigher Ukraine")).toBeNull();
	});

	it("prefers Ukrainian letters over Russian patterns in a mixed term", () => {
		expect(termLang("металлодетектор для харчової промисловості")).toBe("uk");
	});
});
