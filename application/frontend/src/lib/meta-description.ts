/** Search engines show about 160 characters of a meta description. */
export const META_DESCRIPTION_MAX = 160;

/** Shortest cut that still ends on a whole sentence; below it, cut at a word instead. */
const MIN_SENTENCE_CUT = 70;

/**
 * Fits a page description into a meta description. Content descriptions double as the visible
 * intro text and can run to several sentences, so the page keeps the full text and only the
 * meta tags get the shortened one: whole sentences when they fit, otherwise whole words
 * followed by an ellipsis.
 */
export function toMetaDescription(text: string, max = META_DESCRIPTION_MAX): string {
	const clean = text.replace(/\s+/g, " ").trim();
	if (clean.length <= max) return clean;

	const head = clean.slice(0, max + 1);
	let sentenceEnd = -1;
	for (const match of head.matchAll(/[.!?](?=\s)/g)) {
		if (match.index + 1 <= max) sentenceEnd = match.index + 1;
	}
	if (sentenceEnd >= MIN_SENTENCE_CUT) return clean.slice(0, sentenceEnd);

	const words = clean.slice(0, max).split(" ");
	words.pop();
	return `${words.join(" ").replace(/[\s,;:—–-]+$/, "")}…`;
}
