import { desc, eq, inArray, lt } from 'drizzle-orm';
import type { Db } from '../db/client';
import { activity, boards, cards, columns, docs, labels, principals } from '../db/schema';
import {
	canReadCard,
	canReadDoc,
	household,
	isBoardListed,
	isCardListed,
	isDocListed,
	type Actor,
	type Board,
	type Card,
	type Doc
} from './access';

export type Activity = typeof activity.$inferSelect;

/** An event with everything a feed row needs: who did it, and to what. */
export type FeedItem = {
	entry: Activity;
	actor: Actor;
	/** null when the object is gone — activity FKs are ON DELETE SET NULL. */
	subject: { type: 'board' | 'card' | 'doc'; id: string; title: string } | null;
	/**
	 * Display names for the ids an event mentions only inside `data` — the
	 * column a card moved to, the principal assigned, the label added.
	 *
	 * The activity log stores ids, not names, because names change and the log
	 * is append-only; resolving them at read time is what lets an old event
	 * still say "moved to In progress" after that column was renamed. An id
	 * whose row is gone is simply absent, and the phrasing degrades to the
	 * verb alone rather than printing a raw UUID at the user.
	 */
	names: Record<string, string>;
};

// How many raw rows to pull per pass while filtering. The instance-wide feed
// has no SQL visibility predicate (see the note on visibleTo below), so it
// pages until it has enough visible rows or the log is exhausted.
const PAGE = 120;
const MAX_PASSES = 8;

/**
 * What to call a document in a feed.
 *
 * A card's description is a row in `docs` with a NULL title — deliberately, so
 * a card and its description can never disagree about their name: the title
 * lives on the card and the doc carries only the body. Falling back to the
 * literal "Untitled" therefore mislabelled the most common event this app
 * produces, rendering every description save as "edited Untitled · v5".
 *
 * `cards.doc_id` is unique, so the owning card is one indexed lookup, batched
 * here across the whole page of rows rather than run per row.
 */
function docTitles(db: Db, rows: Doc[]): Map<string, string> {
	const titles = new Map<string, string>();
	const untitled: string[] = [];
	for (const doc of rows) {
		if (doc.title) titles.set(doc.id, doc.title);
		else untitled.push(doc.id);
	}
	if (untitled.length) {
		for (const owner of db
			.select({ docId: cards.docId, title: cards.title })
			.from(cards)
			.where(inArray(cards.docId, untitled))
			.all()) {
			if (owner.docId) titles.set(owner.docId, owner.title);
		}
	}
	// A standalone document really can be untitled, and a card doc whose card
	// has been deleted has nothing left to borrow.
	for (const doc of rows) if (!titles.has(doc.id)) titles.set(doc.id, 'Untitled');
	return titles;
}

/**
 * The instance-wide activity feed, filtered to what the actor may DISCOVER.
 *
 * This is a discovery surface, so rows are filtered with the Listed
 * predicates, never `canRead*`: a link-shared item is world-readable at its
 * URL, but surfacing its activity (and so its id — the capability) here would
 * broadcast the link to every account holder. The predicates are the same
 * JS ones the rest of the app uses — a second SQL implementation of
 * visibility would be a second thing to keep correct, and the failure mode
 * when the two drift is a leak — so the cost is deliberate: over-fetch and
 * filter, never re-derive.
 *
 * An event whose object is gone (or which never had one) is shown only to the
 * actor's own household. `doc.deleted` carries the title in `data`, so a
 * looser rule would leak the names of deleted private documents.
 */
export function recentFeed(db: Db, actor: Actor, limit = 20): FeedItem[] {
	const unit = household(db, actor);
	const boardCache = new Map<string, Board | undefined>();
	const cardCache = new Map<string, Card | undefined>();
	const docCache = new Map<string, Doc | undefined>();

	const load = <T>(cache: Map<string, T | undefined>, id: string, fetch: () => T | undefined) => {
		if (!cache.has(id)) cache.set(id, fetch());
		return cache.get(id);
	};
	const board = (id: string) =>
		load(boardCache, id, () => db.select().from(boards).where(eq(boards.id, id)).get());
	const card = (id: string) =>
		load(cardCache, id, () => db.select().from(cards).where(eq(cards.id, id)).get());
	const doc = (id: string) =>
		load(docCache, id, () => db.select().from(docs).where(eq(docs.id, id)).get());
	// This feed resolves one row at a time, so the borrowed card title is cached
	// alongside everything else rather than batched.
	const titleCache = new Map<string, string>();
	const docTitle = (d: Doc) => {
		if (!titleCache.has(d.id)) titleCache.set(d.id, docTitles(db, [d]).get(d.id) ?? 'Untitled');
		return titleCache.get(d.id)!;
	};

	// A row is visible if EVERY object it names is listed for the viewer: an
	// event that mentions both a private card and its public board must not
	// appear just because the board is public.
	const visibleTo = (row: Activity): boolean => {
		let named = false;
		if (row.cardId) {
			named = true;
			const c = card(row.cardId);
			if (!c || !isCardListed(db, unit, c)) return false;
		}
		if (row.docId) {
			named = true;
			const d = doc(row.docId);
			if (!d || !isDocListed(db, unit, d)) return false;
		}
		if (row.boardId) {
			named = true;
			const b = board(row.boardId);
			if (!b || !isBoardListed(db, unit, b)) return false;
		}
		return named || unit.includes(row.actorId);
	};

	const subjectOf = (row: Activity): FeedItem['subject'] => {
		if (row.cardId) {
			const c = card(row.cardId);
			if (c) return { type: 'card', id: c.id, title: c.title };
		}
		if (row.docId) {
			const d = doc(row.docId);
			if (d) return { type: 'doc', id: d.id, title: docTitle(d) };
		}
		if (row.boardId) {
			const b = board(row.boardId);
			if (b) return { type: 'board', id: b.id, title: b.name };
		}
		return null;
	};

	const visible: Activity[] = [];
	let before: Date | null = null;
	for (let pass = 0; pass < MAX_PASSES && visible.length < limit; pass++) {
		const rows: Activity[] = db
			.select()
			.from(activity)
			.where(before ? lt(activity.createdAt, before) : undefined)
			.orderBy(desc(activity.createdAt), desc(activity.id))
			.limit(PAGE)
			.all();
		if (rows.length === 0) break;
		for (const row of rows) {
			if (visible.length >= limit) break;
			if (visibleTo(row)) visible.push(row);
		}
		if (rows.length < PAGE) break;
		before = rows[rows.length - 1].createdAt;
	}

	return enrich(db, visible, subjectOf);
}

/** Ids an event references from inside its JSON payload rather than a column. */
type ActivityData = {
	principalId?: string;
	labelId?: string;
	columnId?: string;
	docId?: string;
	to?: { columnId?: string } | null;
	from?: { columnId?: string } | null;
};

function referencedIds(rows: Activity[]): {
	columnIds: string[];
	principalIds: string[];
	labelIds: string[];
	docIds: string[];
} {
	const columnIds = new Set<string>();
	const principalIds = new Set<string>();
	const labelIds = new Set<string>();
	const docIds = new Set<string>();
	for (const row of rows) {
		const data = (row.data ?? {}) as ActivityData;
		if (data.columnId) columnIds.add(data.columnId);
		if (data.to?.columnId) columnIds.add(data.to.columnId);
		if (data.from?.columnId) columnIds.add(data.from.columnId);
		if (data.principalId) principalIds.add(data.principalId);
		if (data.labelId) labelIds.add(data.labelId);
		if (data.docId) docIds.add(data.docId);
	}
	return {
		columnIds: [...columnIds],
		principalIds: [...principalIds],
		labelIds: [...labelIds],
		docIds: [...docIds]
	};
}

/** Attach actors, resolved subjects and payload names — a few queries per page. */
function enrich(
	db: Db,
	rows: Activity[],
	subjectOf: (row: Activity) => FeedItem['subject']
): FeedItem[] {
	if (rows.length === 0) return [];

	const { columnIds, principalIds, labelIds, docIds } = referencedIds(rows);
	const actorIds = [...new Set([...rows.map((r) => r.actorId), ...principalIds])];

	const actors = new Map(
		db
			.select()
			.from(principals)
			.where(inArray(principals.id, actorIds))
			.all()
			.map((p) => [p.id, p])
	);

	const names: Record<string, string> = {};
	for (const [id, principal] of actors) names[id] = principal.displayName;
	if (columnIds.length) {
		for (const column of db.select().from(columns).where(inArray(columns.id, columnIds)).all()) {
			names[column.id] = column.name;
		}
	}
	if (labelIds.length) {
		for (const label of db.select().from(labels).where(inArray(labels.id, labelIds)).all()) {
			names[label.id] = label.name;
		}
	}
	// Safe to resolve unconditionally: every caller filters rows naming an
	// invisible doc before enrichment, and a deleted doc simply resolves to
	// nothing — the phrasing degrades to the bare verb.
	if (docIds.length) {
		const rows = db.select().from(docs).where(inArray(docs.id, docIds)).all();
		for (const [id, title] of docTitles(db, rows)) names[id] = title;
	}

	return rows.flatMap((entry) => {
		const actor = actors.get(entry.actorId);
		// An event whose actor row is gone can't be attributed, and an
		// unattributed event in a feed about who-did-what is noise.
		if (!actor) return [];
		return [{ entry, actor, subject: subjectOf(entry), names }];
	});
}

/**
 * Enrich an already-container-asserted feed (a board's, card's, or doc's own
 * rows — the viewer presented that container's id, so `canRead*` is the right
 * family here). The container assert admits the viewer to ONE object's rows,
 * but a board feed also carries rows about cards and filed docs whose own
 * grants the viewer may lack — a private card that has since moved away, a
 * private doc filed under the board (its title would leak). So every row
 * naming a card or a doc is re-checked. Boards named on rows deliberately are
 * NOT: a card's own feed must keep showing its events even when the card sits
 * on a private board.
 */
export function enrichFeed(db: Db, actor: Actor, rows: Activity[]): FeedItem[] {
	const boardIds = [...new Set(rows.flatMap((r) => (r.boardId ? [r.boardId] : [])))];
	const cardIds = [...new Set(rows.flatMap((r) => (r.cardId ? [r.cardId] : [])))];
	const docIds = [...new Set(rows.flatMap((r) => (r.docId ? [r.docId] : [])))];

	const boardById = new Map(
		boardIds.length
			? db
					.select()
					.from(boards)
					.where(inArray(boards.id, boardIds))
					.all()
					.map((b) => [b.id, b])
			: []
	);
	const cardById = new Map(
		cardIds.length
			? db
					.select()
					.from(cards)
					.where(inArray(cards.id, cardIds))
					.all()
					.map((c) => [c.id, c])
			: []
	);
	const docById = new Map(
		docIds.length
			? db
					.select()
					.from(docs)
					.where(inArray(docs.id, docIds))
					.all()
					.map((d) => [d.id, d])
			: []
	);

	const needsCheck = (r: Activity): boolean => Boolean(r.cardId || r.docId);
	const unit = rows.some(needsCheck) ? household(db, actor) : [];
	const visible = rows.filter((row) => {
		if (!needsCheck(row)) return true; // board-only: container-checked
		const c = row.cardId ? cardById.get(row.cardId) : undefined;
		const d = row.docId ? docById.get(row.docId) : undefined;
		// A deleted object cannot leak; a present-but-invisible one can.
		if (c && !canReadCard(db, unit, c)) return false;
		if (d && !canReadDoc(db, unit, d)) return false;
		return true;
	});

	const titleByDocId = docTitles(db, [...docById.values()]);

	return enrich(db, visible, (row) => {
		const c = row.cardId ? cardById.get(row.cardId) : undefined;
		if (c) return { type: 'card', id: c.id, title: c.title };
		const d = row.docId ? docById.get(row.docId) : undefined;
		if (d) return { type: 'doc', id: d.id, title: titleByDocId.get(d.id) ?? 'Untitled' };
		const b = row.boardId ? boardById.get(row.boardId) : undefined;
		if (b) return { type: 'board', id: b.id, title: b.name };
		return null;
	});
}
