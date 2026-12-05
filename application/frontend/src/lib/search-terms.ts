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

/** Other names buyers search for a catalogue page (the CMS "Other names" list), cleaned. */
export function getSearchTerms(source: { searchTerms?: TermList }, title?: string): string[] {
	return cleanTerms(source.searchTerms, title);
}

// Letters that exist only in Ukrainian, plus the apostrophe inside a word (п'ять, м'ясо)
const UKRAINIAN_LETTERS = /[іїєґ]|[а-я]['’ʼ][а-я]/;
// Letters that exist only in Russian
const RUSSIAN_LETTERS = /[ыэъё]/;
// Spellings that Ukrainian writes differently: конвейер (конвеєр), металл (метал),
// маркировка (маркування), купить (купити), -ия (-ія), -ой (-ий), -ая/-ое/-ие endings
// (a JS word boundary does not see Cyrillic letters, so word ends are a look-ahead for a non-letter)
const RUSSIAN_PATTERNS = /йе|лл|ировк|ирован|(?:[иая]ть|ия|ой|ая|ое|ие)(?![а-яіїєґё])/;

/**
 * Language of a search term, guessed from its spelling: "uk", "ru", or null for a term with no
 * Cyrillic (brand and model names, English). Ukrainian letters win over Russian patterns; a
 * Cyrillic term with no marker of either language counts as Ukrainian.
 */
export function termLang(term: string): "uk" | "ru" | null {
	const text = term.toLowerCase();
	if (!/[а-яіїєґё]/.test(text)) return null;
	if (UKRAINIAN_LETTERS.test(text)) return "uk";
	if (RUSSIAN_LETTERS.test(text) || RUSSIAN_PATTERNS.test(text)) return "ru";
	return "uk";
}
