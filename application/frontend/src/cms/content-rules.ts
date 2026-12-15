import { slugify } from "./slugify";

export type Locale = "ua" | "en";
export const LOCALES: Locale[] = ["ua", "en"];

type Fields = Record<string, unknown> | undefined;

// Fields that are `required` and `i18n: true` in the CMS config, per collection.
// Decap validates `required` only for the open locale tab, so these are checked here for both.
export const REQUIRED_FIELDS: Record<string, string[]> = {
	equipment: ["title", "description"],
	wiki: ["title", "description", "body"],
};

const blank = (value: unknown) => !String(value ?? "").trim();
const cap = (text: string) => text.charAt(0).toUpperCase() + text.slice(1);

/** Problems of one equipment or wiki entry. `data` holds the fields of each locale. */
export function entryProblems(collection: string, data: Record<Locale, Fields>): string[] {
	return (REQUIRED_FIELDS[collection] ?? []).flatMap((field) => {
		const missing = LOCALES.filter((locale) => blank(data[locale]?.[field]));
		return missing.length
			? [`${cap(field)} is empty in ${missing.map((l) => l.toUpperCase()).join(", ")}`]
			: [];
	});
}

export interface TaxonomyItem {
	slug?: unknown;
	title?: unknown;
	description?: unknown;
}

/** Problems of the category or industry list (both languages live in one JSON file). */
export function taxonomyProblems(
	label: string,
	items: Record<Locale, TaxonomyItem[] | undefined>
): string[] {
	const problems: string[] = [];
	const ua = items.ua ?? [];
	const en = items.en ?? [];
	if (ua.length !== en.length) {
		problems.push(`${label}: UA has ${ua.length} items, EN has ${en.length}`);
	}
	for (const locale of LOCALES) {
		(items[locale] ?? []).forEach((item, index) => {
			for (const field of ["title", "description"] as const) {
				if (blank(item[field])) {
					problems.push(`${label} ${index + 1} (${locale.toUpperCase()}): ${field} is empty`);
				}
			}
		});
	}
	// The slug is the URL name: an existing one, else made from the EN title (see category-slugs.ts)
	const slugs = en.map((item) => String(item.slug ?? "").trim() || slugify(item.title));
	const twice = [...new Set(slugs.filter((slug, i) => slug && slugs.indexOf(slug) !== i))];
	if (twice.length) {
		problems.push(
			`${label}: two items would get the same URL name "${twice.join('", "')}"; give them different English titles`
		);
	}
	return problems;
}

/** Partners pick a city by its English name, so two cities must not share it. */
export function cityProblems(cities: { name?: { en?: unknown } }[]): string[] {
	const names = cities.map((city) => String(city.name?.en ?? "").trim());
	const twice = [...new Set(names.filter((name, i) => name && names.indexOf(name) !== i))];
	return twice.map(
		(name) => `City name "${name}" is used twice; partners pick a city by its English name`
	);
}
