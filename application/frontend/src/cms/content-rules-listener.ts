import type CMS from "decap-cms-app";
import {
	cityProblems,
	entryProblems,
	type Locale,
	type TaxonomyItem,
	taxonomyProblems,
} from "./content-rules";

type Listener = Parameters<typeof CMS.registerEventListener>[0];

// Minimal structural view of the Immutable.js entry Decap passes (getIn() is typed `unknown`)
interface Entry {
	get(key: string): unknown;
	getIn(path: (string | number)[]): unknown;
}
interface Plain {
	toJS(): unknown;
}

const plain = <T>(value: unknown): T | undefined =>
	value && typeof (value as Plain).toJS === "function" ? ((value as Plain).toJS() as T) : undefined;

// Default locale first: its data lives in `data`, the others in `i18n.<locale>.data`
const localeData = (e: Entry, locale: Locale) =>
	plain<Record<string, unknown>>(e.getIn(locale === "ua" ? ["data"] : ["i18n", locale, "data"]));

// Category and industry files keep both languages in one file. Decap hands the default locale
// over as `data` and the other as `i18n.en.data`; category-slugs.ts reads `data.<locale>` instead,
// so both shapes are accepted.
const listOf = (e: Entry, locale: Locale, key: string) =>
	plain<TaxonomyItem[]>(e.getIn(["data", locale, key])) ??
	plain<TaxonomyItem[]>(
		locale === "ua" ? e.getIn(["data", key]) : e.getIn(["i18n", locale, "data", key])
	);

const TAXONOMY = [
	{ key: "categories", label: "Category" },
	{ key: "industries", label: "Industry" },
];

function problemsOf(e: Entry): string[] {
	const collection = e.get("collection") as string;
	if (collection === "equipment" || collection === "wiki") {
		return entryProblems(collection, { ua: localeData(e, "ua"), en: localeData(e, "en") });
	}
	if (collection === "equipment-categories") {
		return TAXONOMY.flatMap(({ key, label }) => {
			const ua = listOf(e, "ua", key);
			const en = listOf(e, "en", key);
			// Only when both lists were found: a shape Decap did not give us must never block a save
			return ua && en ? taxonomyProblems(label, { ua, en }) : [];
		});
	}
	if (collection === "site-data" && e.get("slug") === "city-list") {
		return cityProblems(plain<{ name?: { en?: unknown } }[]>(e.getIn(["data", "cities"])) ?? []);
	}
	return [];
}

const handler: Listener["handler"] = ({ entry }) => {
	const problems = problemsOf(entry as unknown as Entry);
	if (problems.length) {
		throw new Error(
			`Cannot save: ${problems.join("; ")}. Fill the missing text in every language (switch the language in "Writing in" at the top of the editor).`
		);
	}
};

/**
 * Blocks saving content that would fail the tests.
 *
 * Decap validates `required` only for the locale tab that is open, so an entry saved from the
 * UA tab can reach main with an empty EN field. These rules check every language.
 */
export const contentRulesListener: Listener = { name: "preSave", handler };

/**
 * The same check when a draft is published (merged). A browser tab opened before this check
 * shipped still runs the old code and saves a draft without it; this stops that draft.
 */
export const contentRulesPublishListener: Listener = { name: "prePublish", handler };
