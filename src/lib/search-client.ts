import { api } from '$lib/api';

// The browser side of /api/v1/search, shared by the command palette and the
// topbar typeahead so the two stay one behavior with two entrances.

/** Client-side mirror of the server's SearchHit — ships over JSON. */
export type SearchHit = {
	type: 'board' | 'card' | 'doc';
	id: string;
	title: string;
	snippet: string | null;
	boardId: string | null;
};

export type SearchResults = {
	query: string;
	boards: SearchHit[];
	cards: SearchHit[];
	docs: SearchHit[];
	total: number;
};

/**
 * A debounced, stale-proof searcher. Call the returned function on every
 * keystroke; `onResults` fires with the results of the LAST query only —
 * an earlier response arriving late is dropped, never rendered.
 */
export function createSearcher(
	onResults: (results: SearchResults | null) => void,
	delay = 150
): (query: string) => void {
	let timer: ReturnType<typeof setTimeout> | null = null;
	let seq = 0;
	return (query: string) => {
		if (timer) clearTimeout(timer);
		const trimmed = query.trim();
		if (trimmed.length < 2) {
			seq++; // invalidate any in-flight response
			onResults(null);
			return;
		}
		timer = setTimeout(async () => {
			const mine = ++seq;
			try {
				const results = await api.get<SearchResults>(`/search?q=${encodeURIComponent(trimmed)}`);
				if (mine === seq) onResults(results);
			} catch {
				if (mine === seq) onResults(null);
			}
		}, delay);
	};
}
