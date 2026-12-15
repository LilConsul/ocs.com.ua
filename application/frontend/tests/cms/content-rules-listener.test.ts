import { describe, expect, it } from "bun:test";
import { fromJS } from "immutable";
import { contentRulesListener, contentRulesPublishListener } from "@/cms/content-rules-listener";

const run = (entry: unknown) => (contentRulesListener.handler as any)({ entry: fromJS(entry) });

const full = { title: "T", description: "D", body: "B" };

describe("contentRulesListener", () => {
	it("runs on preSave and prePublish", () => {
		expect(contentRulesListener.name).toBe("preSave");
		expect(contentRulesPublishListener.name).toBe("prePublish");
	});

	it("passes a complete equipment entry", () => {
		expect(
			run({ collection: "equipment", data: full, i18n: { en: { data: full } } })
		).toBeUndefined();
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

	it("rejects an empty EN title (the locale tab that was never opened)", () => {
		expect(() =>
			run({
				collection: "equipment",
				data: full,
				i18n: { en: { data: { file_name: "hc-ml", description: "D" } } },
			})
		).toThrow(/Title is empty in EN/);
	});

	it("rejects a missing UA title", () => {
		expect(() =>
			run({
				collection: "equipment",
				data: { ...full, title: "" },
				i18n: { en: { data: full } },
			})
		).toThrow(/Title is empty in UA/);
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

	it("reads category lists in Decap's default-locale shape too (data plus i18n.en.data)", () => {
		const cat = (title: string) => ({ slug: "", title, description: "d" });
		expect(() =>
			run({
				collection: "equipment-categories",
				slug: "industries",
				data: { industries: [cat("А"), cat("Б")] },
				i18n: { en: { data: { industries: [cat("A")] } } },
			})
		).toThrow(/UA has 2 items, EN has 1/);
	});

	it("does not block a save when one language list is absent", () => {
		expect(
			run({
				collection: "equipment-categories",
				slug: "industries",
				data: { industries: [{ slug: "", title: "А", description: "d" }] },
			})
		).toBeUndefined();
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
