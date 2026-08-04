import { and, eq, inArray, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import type { Db } from '../db/client';
import { boards, cards, docs } from '../db/schema';
import { boardListedWhere, cardListedWhere, docListedWhere, household, type Actor } from './access';

export type SearchHit = {
	type: 'board' | 'card' | 'doc';
	id: string;
	title: string;
	/** Where the match was found, for the result row's second line. */
	snippet: string | null;
	/** Set on cards that sit on a board, so the row can name it. */
	boardId: string | null;
};

export type SearchResults = {
	query: string;
	boards: SearchHit[];
	cards: SearchHit[];
	docs: SearchHit[];
	total: number;
};

const PER_TYPE = 20;
const SNIPPET_RADIUS = 60;

/**
 * `%` and `_` are wildcards in LIKE, so a user searching for "100%" would
 * otherwise get a prefix match on "100". Escaped with a backslash, declared
 * via ESCAPE — SQLite has no default escape character.
 */
function escapeLike(term: string): string {
	return term.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function contains(column: SQLiteColumn, term: string): SQL {
	return sql`${column} LIKE ${`%${escapeLike(term)}%`} ESCAPE '\\'`;
}

/**
 * Markdown flattened for display.
 *
 * A snippet is a preview, not a document. Fences, heading hashes, table pipes
 * and task boxes are structure, and structure quoted one line at a time is
 * noise — `- [x] Read tools return the same…` reads worse than the sentence
 * inside it. Matching still happens against the raw content in SQL; this only
 * decides what the row shows.
 */
function plain(content: string): string {
	return content
		.replace(/```[\s\S]*?```/g, ' ')
		.replace(/`([^`]*)`/g, '$1')
		.replace(/!?\[([^\]]*)\]\([^)]*\)/g, '$1')
		.replace(/^\s{0,3}#{1,6}\s+/gm, '')
		.replace(/^\s*>\s?/gm, '')
		.replace(/^\s*[-*+]\s+(\[[ xX]\]\s+)?/gm, '')
		.replace(/^\s*\d+\.\s+/gm, '')
		.replace(/\|/g, ' ')
		.replace(/^\s*[-:| ]{3,}\s*$/gm, ' ')
		.replace(/[*_]{1,3}(?=\S)([^*_]+)[*_]{1,3}/g, '$1')
		.replace(/\s+/g, ' ')
		.trim();
}

/** A window of the content around the first match, so the row shows why it hit. */
function snippet(content: string | null, term: string): string | null {
	if (!content) return null;
	const text = plain(content);
	if (!text) return null;

	const at = text.toLowerCase().indexOf(term.toLowerCase());
	// The SQL matched the RAW content, so a term split by markup (`**st**able`)
	// can be absent here. The opening of the document is still better context
	// than an empty second line.
	if (at === -1)
		return text.length > SNIPPET_RADIUS * 2 ? `${text.slice(0, SNIPPET_RADIUS * 2)}…` : text;

	let start = Math.max(0, at - SNIPPET_RADIUS);
	let end = Math.min(text.length, at + term.length + SNIPPET_RADIUS);
	// Snap to whole words, inwards, so a preview never opens or closes on half
	// of one. Never past the match itself — the term is why the row is here.
	if (start > 0) {
		const space = text.indexOf(' ', start);
		if (space !== -1 && space < at) start = space + 1;
	}
	if (end < text.length) {
		const space = text.lastIndexOf(' ', end);
		if (space > at + term.length) end = space;
	}
	return `${start > 0 ? '…' : ''}${text.slice(start, end).trim()}${end < text.length ? '…' : ''}`;
}

/**
 * Instance-wide search across boards, cards and documents.
 *
 * Substring matching over titles and bodies — no index, no ranking, no FTS.
 * That is a deliberate v1 floor: a self-hosted instance holds thousands of
 * rows, not millions, and SQLite scans that in under a millisecond. If it ever
 * stops being enough, the replacement is an FTS5 virtual table behind this
 * same signature.
 *
 * Visibility reuses the existing WHERE fragments, so a search can never surface
 * something the board or card view would hide. Card BODIES are searched too
 * (a card's description is a doc), which is what makes this useful rather than
 * a title-prefix toy.
 */
export function search(db: Db, actor: Actor, rawQuery: string): SearchResults {
	const query = rawQuery.trim();
	const empty: SearchResults = { query, boards: [], cards: [], docs: [], total: 0 };
	if (query.length < 2) return empty;

	const unit = household(db, actor);

	const boardHits: SearchHit[] = db
		.select()
		.from(boards)
		.where(
			and(
				isNull(boards.archivedAt),
				boardListedWhere(db, unit),
				or(contains(boards.name, query), contains(boards.description, query))
			)
		)
		.limit(PER_TYPE)
		.all()
		.map((b) => ({
			type: 'board' as const,
			id: b.id,
			title: b.name,
			snippet: b.description,
			boardId: null
		}));

	// Cards match on their own title or on their description document. The doc
	// subquery is a separate read so the snippet has the content to quote.
	const bodyMatchDocIds = db
		.select({ id: docs.id, content: docs.content })
		.from(docs)
		.where(and(eq(docs.kind, 'card'), contains(docs.content, query)))
		.all();
	const bodyById = new Map(bodyMatchDocIds.map((d) => [d.id, d.content]));

	const cardHits: SearchHit[] = db
		.select()
		.from(cards)
		.where(
			and(
				isNull(cards.archivedAt),
				cardListedWhere(db, unit),
				bodyById.size
					? or(contains(cards.title, query), inArray(cards.docId, [...bodyById.keys()]))
					: contains(cards.title, query)
			)
		)
		.limit(PER_TYPE)
		.all()
		.map((c) => ({
			type: 'card' as const,
			id: c.id,
			title: c.title,
			snippet: snippet(bodyById.get(c.docId) ?? null, query),
			boardId: c.boardId
		}));

	const docHits: SearchHit[] = db
		.select()
		.from(docs)
		.where(
			and(docListedWhere(db, unit), or(contains(docs.title, query), contains(docs.content, query)))
		)
		.limit(PER_TYPE)
		.all()
		.map((d) => ({
			type: 'doc' as const,
			id: d.id,
			title: d.title ?? 'Untitled',
			snippet: snippet(d.content, query),
			boardId: d.boardId
		}));

	return {
		query,
		boards: boardHits,
		cards: cardHits,
		docs: docHits,
		total: boardHits.length + cardHits.length + docHits.length
	};
}
