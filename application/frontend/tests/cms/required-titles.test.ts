import { describe, expect, it } from "bun:test";
import { fromJS } from "immutable";
import { requiredTitlesListener, requiredTitlesPublishListener } from "@/cms/required-titles";

const run = (collection: string, data: unknown, i18n: unknown) => {
	const entry = fromJS({ collection, data, i18n });
	return (requiredTitlesListener.handler as any)({ entry });
};

describe("requiredTitlesListener", () => {
	it("passes when every locale has a title and a description", () => {
		const out = run(
			"equipment",
			{ title: "Кетчвейєр", description: "Опис" },
			{ en: { data: { title: "Catchweigher", description: "Description" } } }
		);
		expect(out).toBeUndefined();
	});

	it("rejects an empty EN title (the locale tab that was never opened)", () => {
		expect(() =>
			run(
				"equipment",
				{ title: "Кетчвейєр", description: "Опис" },
				{ en: { data: { file_name: "hc-ml", description: "Description" } } }
			)
		).toThrow(/Title for: EN/);
	});

	it("rejects a whitespace-only title", () => {
		expect(() =>
			run(
				"equipment",
				{ title: "Кетчвейєр", description: "Опис" },
				{ en: { data: { title: "   ", description: "Description" } } }
			)
		).toThrow(/Title for: EN/);
	});

	it("rejects a missing UA title", () => {
		expect(() =>
			run(
				"equipment",
				{ title: "", description: "Опис" },
				{ en: { data: { title: "Catchweigher", description: "Description" } } }
			)
		).toThrow(/Title for: UA/);
	});

	it("rejects an empty EN description (saved from the UA tab only)", () => {
		expect(() =>
			run(
				"equipment",
				{ title: "ComScale4", description: "Опис" },
				{ en: { data: { title: "ComScale4" } } }
			)
		).toThrow(/Description for: EN/);
	});

	it("rejects a whitespace-only description", () => {
		expect(() =>
			run(
				"wiki",
				{ title: "Стаття", description: "Опис" },
				{ en: { data: { title: "Article", description: "  " } } }
			)
		).toThrow(/Description for: EN/);
	});

	it("rejects a missing UA description", () => {
		expect(() =>
			run(
				"equipment",
				{ title: "ComScale4" },
				{ en: { data: { title: "ComScale4", description: "Description" } } }
			)
		).toThrow(/Description for: UA/);
	});

	it("reports title and description problems together", () => {
		expect(() => run("equipment", { title: "ComScale4", description: "Опис" }, undefined)).toThrow(
			/Title for: EN; the Description for: EN/
		);
	});

	it("rejects when the EN locale has no data at all", () => {
		expect(() => run("wiki", { title: "Стаття", description: "Опис" }, undefined)).toThrow(/EN/);
	});

	it("applies to wiki too", () => {
		expect(() =>
			run(
				"wiki",
				{ title: "Стаття", description: "Опис" },
				{ en: { data: { title: "", description: "Description" } } }
			)
		).toThrow(/EN/);
	});

	it("ignores other collections", () => {
		expect(run("site-data", {}, undefined)).toBeUndefined();
	});

	it("also runs when a draft is published, so a stale editor tab cannot merge an incomplete draft", () => {
		expect(requiredTitlesListener.name).toBe("preSave");
		expect(requiredTitlesPublishListener.name).toBe("prePublish");
		const entry = fromJS({
			collection: "equipment",
			data: { title: "Система", description: "Опис" },
			i18n: { en: { data: { file_name: "tqs-hc-a-te" } } },
		});
		expect(() => (requiredTitlesPublishListener.handler as any)({ entry })).toThrow(/EN/);
	});
});
