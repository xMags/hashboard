const MAX_WORDS = 8;

export type TextPart = { text: string; isMatch: boolean };

/** The words of a search. Each has to appear, in any order. */
export function searchWords(query: string): string[] {
	const words = query.trim().split(/\s+/).filter(Boolean);
	return [...new Set(words)].slice(0, MAX_WORDS);
}

/** Text cut where the searched words appear, so a result can show why it matched. */
export function highlightParts(text: string, query: string): TextPart[] {
	const words = searchWords(query);
	if (!words.length) return [{ text, isMatch: false }];

	// Longest first, so "checklist" wins over "check" where both would match.
	const pattern = words
		.toSorted((a, b) => b.length - a.length)
		.map(escapeRegExp)
		.join('|');

	// Splitting on a captured group puts the matches at the odd positions.
	return text
		.split(new RegExp(`(${pattern})`, 'gi'))
		.map((part, index) => ({ text: part, isMatch: index % 2 === 1 }))
		.filter((part) => part.text);
}

function escapeRegExp(text: string): string {
	return text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}
