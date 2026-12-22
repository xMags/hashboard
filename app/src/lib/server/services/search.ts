import { and, eq, isNull, or, sql, type SQL } from 'drizzle-orm';
import type { SQLiteColumn } from 'drizzle-orm/sqlite-core';
import { searchWords } from '$lib/search-words';
import type { Db } from '../db/client';
import { boards, cards, docs } from '../db/schema';
import { boardListedWhere, cardListedWhere, docListedWhere, household, type Actor } from './access';

export type SearchHit = {
	type: 'board' | 'card' | 'doc';
	id: string;
	title: string;
	/** Where the match was found, for the result row's second line. */
	snippet: string | null;
	/** The board a card sits on or a document is filed under. */
	boardId: string | null;
	/** Every word is in the title, so this is probably the thing looked for. */
	inTitle: boolean;
	updatedAt: Date;
};

export type SearchResults = {
	query: string;
	boards: SearchHit[];
	cards: SearchHit[];
	docs: SearchHit[];
	/** Everything that matched, which can be more than the hits returned. */
	total: number;
};

type Match = Omit<SearchHit, 'snippet' | 'inTitle'> & { body: string | null };

const PER_TYPE = 20;
/** Short before the match, so it is still on screen where a row is narrow. */
const SNIPPET_BEFORE = 28;
const SNIPPET_AFTER = 92;
const SNIPPET_LENGTH = SNIPPET_BEFORE + SNIPPET_AFTER;

/**
 * `%` and `_` are wildcards in LIKE, so a user searching for "100%" would
 * otherwise get a prefix match on "100". Escaped with a backslash, declared
 * via ESCAPE; SQLite has no default escape character.
 */
function escapeLike(term: string): string {
	return term.replace(/[\\%_]/g, (m) => `\\${m}`);
}

function contains(column: SQLiteColumn, term: string): SQL {
	return sql`${column} LIKE ${`%${escapeLike(term)}%`} ESCAPE '\\'`;
}

/** Each word appears in at least one of the columns. */
function containsEveryWord(columns: SQLiteColumn[], words: string[]): SQL | undefined {
	return and(...words.map((word) => or(...columns.map((column) => contains(column, word)))));
}

/**
 * Markdown flattened for display.
 *
 * A snippet is a preview, not a document. Fences, heading hashes, table pipes
 * and task boxes are structure, and structure quoted one line at a time is
 * noise: `- [x] Read tools return the same…` reads worse than the sentence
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
function snippet(content: string | null, query: string, words: string[]): string | null {
	if (!content) return null;
	const text = plain(content);
	if (!text) return null;

	const { term, at } = firstMatch(text, query, words);
	// The SQL matched the RAW content, so a term split by markup (`**st**able`)
	// can be absent here. The opening of the document is still better context
	// than an empty second line.
	if (at === -1) return text.length > SNIPPET_LENGTH ? `${text.slice(0, SNIPPET_LENGTH)}…` : text;

	let start = Math.max(0, at - SNIPPET_BEFORE);
	let end = Math.min(text.length, at + term.length + SNIPPET_AFTER);
	// Snap to whole words, inwards, so a preview never opens or closes on half
	// of one. Never past the match itself: the term is why the row is here.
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

/** Where to quote from: the whole phrase if it is there, else the first word. */
function firstMatch(text: string, query: string, words: string[]): { term: string; at: number } {
	const haystack = text.toLowerCase();
	const positionOf = (term: string) => ({ term, at: haystack.indexOf(term.toLowerCase()) });

	const phrase = positionOf(query);
	if (phrase.at !== -1) return phrase;

	const [first] = words
		.map(positionOf)
		.filter(({ at }) => at !== -1)
		.sort((a, b) => a.at - b.at);
	return first ?? phrase;
}

/**
 * Instance-wide search across boards, cards and documents.
 *
 * Every word has to appear, in any order, in the title or the body. Things
 * whose title has all of them come first, then whatever changed last.
 *
 * Substring matching: no index and no FTS. That is a deliberate v1 floor: a
 * self-hosted instance holds thousands of rows, not millions, and SQLite scans
 * that quickly. If it ever stops being enough, the replacement is an FTS5
 * virtual table behind this same signature.
 *
 * Visibility reuses the existing WHERE fragments, so a search can never surface
 * something the board or card view would hide. Card BODIES are searched too
 * (a card's description is a doc), which is what makes this useful rather than
 * a title-prefix toy.
 */
export function search(db: Db, actor: Actor, rawQuery: string): SearchResults {
	const query = rawQuery.trim();
	if (query.length < 2) return { query, boards: [], cards: [], docs: [], total: 0 };

	const words = searchWords(query);
	const unit = household(db, actor);
	const boardMatches = matchingBoards(db, unit, words);
	const cardMatches = matchingCards(db, unit, words);
	const docMatches = matchingDocs(db, unit, words);

	return {
		query,
		boards: bestHits(boardMatches, query, words),
		cards: bestHits(cardMatches, query, words),
		docs: bestHits(docMatches, query, words),
		total: boardMatches.length + cardMatches.length + docMatches.length
	};
}

function matchingBoards(db: Db, unit: string[], words: string[]): Match[] {
	return db
		.select()
		.from(boards)
		.where(
			and(
				isNull(boards.archivedAt),
				boardListedWhere(db, unit),
				containsEveryWord([boards.name, boards.description], words)
			)
		)
		.all()
		.map((board) => ({
			type: 'board' as const,
			id: board.id,
			title: board.name,
			body: board.description,
			boardId: null,
			updatedAt: board.updatedAt
		}));
}

function matchingCards(db: Db, unit: string[], words: string[]): Match[] {
	return db
		.select({
			id: cards.id,
			title: cards.title,
			body: docs.content,
			boardId: cards.boardId,
			updatedAt: cards.updatedAt
		})
		.from(cards)
		.leftJoin(docs, eq(docs.id, cards.docId))
		.where(
			and(
				isNull(cards.archivedAt),
				cardListedWhere(db, unit),
				containsEveryWord([cards.title, docs.content], words)
			)
		)
		.all()
		.map((card) => ({ type: 'card' as const, ...card }));
}

function matchingDocs(db: Db, unit: string[], words: string[]): Match[] {
	return db
		.select()
		.from(docs)
		.where(and(docListedWhere(db, unit), containsEveryWord([docs.title, docs.content], words)))
		.all()
		.map((doc) => ({
			type: 'doc' as const,
			id: doc.id,
			title: doc.title ?? 'Untitled',
			body: doc.content,
			boardId: doc.boardId,
			updatedAt: doc.updatedAt
		}));
}

function bestHits(matches: Match[], query: string, words: string[]): SearchHit[] {
	return matches
		.map((match) => {
			const missing = wordsNotIn(match.title, words);
			return { ...match, missing, inTitle: missing.length === 0 };
		})
		.sort(byTitleThenRecent)
		.slice(0, PER_TYPE)
		.map(({ body, missing, ...hit }) => ({
			...hit,
			// The title speaks for the words it has; quote one it does not.
			snippet: snippet(body, query, missing.length ? missing : words)
		}));
}

function wordsNotIn(title: string, words: string[]): string[] {
	const lowerTitle = title.toLowerCase();
	return words.filter((word) => !lowerTitle.includes(word.toLowerCase()));
}

function byTitleThenRecent(
	a: Pick<SearchHit, 'inTitle' | 'updatedAt'>,
	b: Pick<SearchHit, 'inTitle' | 'updatedAt'>
): number {
	const byTitle = Number(b.inTitle) - Number(a.inTitle);
	return byTitle || b.updatedAt.getTime() - a.updatedAt.getTime();
}
