/** Other names buyers search for a catalogue page, set in the CMS per language. */
export interface SearchTerms {
	terms: string[];
	termsRu: string[];
}

type TermList = readonly (string | null | undefined)[] | null | undefined;

/** Trim, drop empty entries and entries equal to `exclude`, de-duplicate case-insensitively. */
export function cleanTerms(list: TermList, exclude?: string): string[] {
	const seen = new Set<string>();
	const skip = exclude?.trim().toLowerCase();
	if (skip) seen.add(skip);
	const result: string[] = [];
	for (const raw of list ?? []) {
		const term = raw?.trim();
		if (!term) continue;
		const key = term.toLowerCase();
		if (seen.has(key)) continue;
		seen.add(key);
		result.push(term);
	}
	return result;
}

/** Cleaned terms of a page; a Russian term already in the main list is dropped. */
export function getSearchTerms(
	source: { searchTerms?: TermList; searchTermsRu?: TermList },
	title?: string
): SearchTerms {
	const terms = cleanTerms(source.searchTerms, title);
	const termsRu = cleanTerms(source.searchTermsRu, title);
	const known = new Set(terms.map((t) => t.toLowerCase()));
	return { terms, termsRu: termsRu.filter((t) => !known.has(t.toLowerCase())) };
}

export function flatTerms(t: SearchTerms): string[] {
	return [...t.terms, ...t.termsRu];
}
