import type CMS from "decap-cms-app";

type Listener = Parameters<typeof CMS.registerEventListener>[0];

// Minimal structural view of the Immutable.js entry Decap passes (getIn() is typed `unknown`)
interface Entry {
	get(key: string): unknown;
	getIn(path: (string | number)[]): unknown;
}

// Collections whose every locale file must carry the required fields
const COLLECTIONS = ["equipment", "wiki"];

// Fields that are `required` and `i18n: true` in the CMS config for both collections
const FIELDS: { name: string; label: string }[] = [
	{ name: "title", label: "Title" },
	{ name: "description", label: "Description" },
];

// Default locale first: its data lives in `data`, the others in `i18n.<locale>.data`
const LOCALES: { code: string; path: (field: string) => string[] }[] = [
	{ code: "ua", path: (field) => ["data", field] },
	{ code: "en", path: (field) => ["i18n", "en", "data", field] },
];

const handler: Listener["handler"] = ({ entry }) => {
	const e = entry as unknown as Entry;
	if (!COLLECTIONS.includes(e.get("collection") as string)) return;

	const problems = FIELDS.flatMap(({ name, label }) => {
		const missing = LOCALES.filter(({ path }) => !String(e.getIn(path(name)) ?? "").trim()).map(
			({ code }) => code.toUpperCase()
		);
		return missing.length ? [`${label} for: ${missing.join(", ")}`] : [];
	});
	if (problems.length) {
		throw new Error(
			`Title and Description are required in every language. Fill in the ${problems.join("; the ")} (switch the language in "Writing in" at the top of the editor).`
		);
	}
};

/**
 * Blocks saving when a locale has no title or description.
 *
 * Decap only validates `required` for the locale tab that is open, so an entry saved from
 * the UA tab gets an EN file without a title (which breaks the Astro build) or without a
 * description (which breaks the product page intro and search snippet).
 */
export const requiredTitlesListener: Listener = { name: "preSave", handler };

/**
 * Same check when a draft is published (merged) from the workflow board. An editor tab that
 * was opened before the preSave check shipped still runs the old code and saves a draft
 * without them; this stops that draft from reaching main.
 */
export const requiredTitlesPublishListener: Listener = { name: "prePublish", handler };
