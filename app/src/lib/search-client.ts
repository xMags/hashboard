import type { ResolvedPathname } from '$app/types';
import { api } from '$lib/api';
import { routes } from '$lib/routes';

// The browser side of /api/v1/search, shared by the search window, the results
// page and the document page's "link a card" menu.

/** Client-side mirror of the server's SearchHit; ships over JSON. */
export type SearchHit = {
	type: 'board' | 'card' | 'doc';
	id: string;
	title: string;
	snippet: string | null;
	boardId: string | null;
	/** Every word is in the title. */
	inTitle: boolean;
	updatedAt: string | Date;
};

const HREF = { board: routes.board, card: routes.card, doc: routes.doc } as const;

export type SearchResults = {
	query: string;
	boards: SearchHit[];
	cards: SearchHit[];
	docs: SearchHit[];
	/** Everything that matched, which can be more than the hits returned. */
	total: number;
};

export function hitHref(hit: Pick<SearchHit, 'type' | 'id'>): ResolvedPathname {
	return HREF[hit.type](hit.id);
}

/** Every kind in one list, best first: boards by name, then what changed last. */
export function rankedHits({ boards, cards, docs }: SearchResults): {
	inTitle: SearchHit[];
	inText: SearchHit[];
} {
	const items = [...cards, ...docs].sort((a, b) => changedAt(b) - changedAt(a));
	const hits = [...boards, ...items];
	return {
		inTitle: hits.filter((hit) => hit.inTitle),
		inText: hits.filter((hit) => !hit.inTitle)
	};
}

function changedAt(hit: SearchHit): number {
	return new Date(hit.updatedAt).getTime();
}

/**
 * A debounced, stale-proof searcher. Call the returned function on every
 * keystroke; `onResults` fires with the results of the LAST query only:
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
