import { and, eq, exists, inArray, or, sql, type AnyColumn, type SQL } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import type { Db } from '../db/client';
import { boards, cardAssignees, cardDocLinks, cards, docs, principals } from '../db/schema';
import { ForbiddenError } from '../errors';
import type { Visibility } from '../../types';

export type Actor = typeof principals.$inferSelect;
export type Board = typeof boards.$inferSelect;
export type Card = typeof cards.$inferSelect;
export type Doc = typeof docs.$inferSelect;

/**
 * Two predicate families, and the rule that separates them (load-bearing):
 *
 * - `canRead*` / `canWrite*` assert access to an ID the caller ALREADY
 *   presented (a URL, an API param). They answer for the whole world on
 *   `link-*` items — that is what "anyone with the link" means.
 * - `*ListedWhere` / `isCardListed` govern DISCOVERY surfaces: lists, search,
 *   the overview feed, backlinks. They never match `link-*` items for
 *   outsiders, because under URL-as-capability an ID is the grant itself —
 *   listing a link-shared item would BE sharing it.
 *
 * Never filter a list with a `canRead*` predicate.
 *
 * Grants cascade downward, as a union: board → its cards (placement) → each
 * card's description doc + linked docs, at the granted level. An artifact's
 * own mode is its direct grant; effective access is the union of its own and
 * its containers'. `docs.board_id` is a filing facet, NOT a cascade edge.
 */

/** Anyone at all may read: every mode except private. */
function worldReadable(visibility: Visibility | null): boolean {
	return visibility !== null && visibility !== 'private';
}

/** Anyone at all may write: link-write only. */
function worldWritable(visibility: Visibility | null): boolean {
	return visibility === 'link-write';
}

/**
 * The access unit is the "household": a human plus every agent they own.
 * Agents act with their owner's credentials, so all members share one view —
 * in both directions (the owner sees what their agents are assigned to).
 *
 * Guest — the synthetic principal behind anonymous link visitors — owns
 * nothing: its unit is empty, so creator/household grants (including
 * canAdminister) never apply to it. Anonymous access flows exclusively
 * through visibility modes and their cascade.
 */
export function household(db: Db, actor: Actor): string[] {
	if (actor.id === GUEST_PRINCIPAL_ID) return [];
	const ownerId = actor.kind === 'agent' ? actor.ownerId! : actor.id;
	const rows = db
		.select({ id: principals.id })
		.from(principals)
		.where(or(eq(principals.id, ownerId), eq(principals.ownerId, ownerId)))
		.all();
	return rows.map((r) => r.id);
}

/** `column IN (unit)` that stays valid SQL when the unit is empty (Guest). */
function inUnit(column: AnyColumn, unit: string[]): SQL {
	return unit.length ? (inArray(column, unit) as SQL) : sql`0`;
}

function isAssignedTo(db: Db, unit: string[], cardId: string): boolean {
	if (!unit.length) return false;
	const row = db
		.select({ cardId: cardAssignees.cardId })
		.from(cardAssignees)
		.where(and(eq(cardAssignees.cardId, cardId), inArray(cardAssignees.principalId, unit)))
		.get();
	return row !== undefined;
}

/** Assignment on any card of the board opens the board (assignment is sharing). */
function isAssignedOnBoard(db: Db, unit: string[], boardId: string): boolean {
	if (!unit.length) return false;
	const row = db
		.select({ id: cards.id })
		.from(cards)
		.innerJoin(cardAssignees, eq(cardAssignees.cardId, cards.id))
		.where(and(eq(cards.boardId, boardId), inArray(cardAssignees.principalId, unit)))
		.get();
	return row !== undefined;
}

function boardById(db: Db, id: string): Board | undefined {
	return db.select().from(boards).where(eq(boards.id, id)).get();
}

// ---------------------------------------------------------------------------
// Point predicates — assert access to a presented ID. Never use in lists.
// ---------------------------------------------------------------------------

export function canReadBoard(db: Db, unit: string[], board: Board): boolean {
	if (worldReadable(board.visibility)) return true;
	if (unit.includes(board.createdBy)) return true;
	return isAssignedOnBoard(db, unit, board.id);
}

/**
 * Board write: household or a link-write board. Assignment on a card grants
 * board READ only — assignment shares the card, not the board's edit rights
 * (and a self-assignment must never be able to mint board-wide write).
 */
export function canWriteBoard(db: Db, unit: string[], board: Board): boolean {
	if (worldWritable(board.visibility)) return true;
	return unit.includes(board.createdBy);
}

export function canReadCard(db: Db, unit: string[], card: Card): boolean {
	if (worldReadable(card.visibility)) return true;
	if (unit.includes(card.createdBy)) return true;
	if (isAssignedTo(db, unit, card.id)) return true;
	if (!card.boardId) return false;
	const board = boardById(db, card.boardId);
	return board !== undefined && canReadBoard(db, unit, board);
}

export function canWriteCard(db: Db, unit: string[], card: Card): boolean {
	if (worldWritable(card.visibility)) return true;
	if (unit.includes(card.createdBy)) return true;
	if (isAssignedTo(db, unit, card.id)) return true;
	if (!card.boardId) return false;
	const board = boardById(db, card.boardId);
	return board !== undefined && canWriteBoard(db, unit, board);
}

function linkingCards(db: Db, docId: string): Card[] {
	// Archived linking cards still cascade: archiving hides from lists, it
	// never revokes access (an archived card stays readable at its URL).
	return db
		.select({ card: cards })
		.from(cardDocLinks)
		.innerJoin(cards, eq(cards.id, cardDocLinks.cardId))
		.where(eq(cardDocLinks.docId, docId))
		.all()
		.map((r) => r.card);
}

/** Card docs resolve through their owning card; standalone docs carry their own mode plus any linking card's grant. */
export function canReadDoc(db: Db, unit: string[], doc: Doc): boolean {
	if (doc.kind === 'card') {
		const card = db.select().from(cards).where(eq(cards.docId, doc.id)).get();
		if (!card) return unit.includes(doc.createdBy);
		return canReadCard(db, unit, card);
	}
	if (worldReadable(doc.visibility)) return true;
	if (unit.includes(doc.createdBy)) return true;
	return linkingCards(db, doc.id).some((card) => canReadCard(db, unit, card));
}

export function canWriteDoc(db: Db, unit: string[], doc: Doc): boolean {
	if (doc.kind === 'card') {
		const card = db.select().from(cards).where(eq(cards.docId, doc.id)).get();
		if (!card) return unit.includes(doc.createdBy);
		return canWriteCard(db, unit, card);
	}
	if (worldWritable(doc.visibility)) return true;
	if (unit.includes(doc.createdBy)) return true;
	return linkingCards(db, doc.id).some((card) => canWriteCard(db, unit, card));
}

/**
 * The card's direct circle: creator household plus current assignees. This —
 * never mode-derived write — is who may assign and unassign, because
 * assignment is a durable grant that survives a visibility flip: if link-write
 * were enough, any stranger holding a link-write URL could self-assign and
 * keep access after the owner revokes the link.
 */
export function isCardInsider(db: Db, unit: string[], card: Card): boolean {
	return unit.includes(card.createdBy) || isAssignedTo(db, unit, card.id);
}

/** Visibility flips, archival, and deletion are reserved for the creator's household. */
export function canAdminister(unit: string[], createdBy: string): boolean {
	return unit.includes(createdBy);
}

/**
 * Card administer, with one extension over the generic rule: Guest-created
 * cards are administrable by the containing board's household. Guest owns
 * nothing, so without this fallback an anonymous contribution could never be
 * archived or deleted by anyone.
 */
export function canAdministerCard(db: Db, unit: string[], card: Card): boolean {
	if (unit.includes(card.createdBy)) return true;
	if (card.createdBy !== GUEST_PRINCIPAL_ID || !card.boardId) return false;
	const board = boardById(db, card.boardId);
	return board !== undefined && unit.includes(board.createdBy);
}

// ---------------------------------------------------------------------------
// Listed predicates — discovery surfaces. `public` and ownership only:
// matching a link-* item here would leak its ID, and the ID is the grant.
// ---------------------------------------------------------------------------

/** WHERE fragment selecting boards that appear in the viewer's lists. */
export function boardListedWhere(db: Db, unit: string[]): SQL {
	return or(
		eq(boards.visibility, 'public'),
		inUnit(boards.createdBy, unit),
		exists(
			db
				.select({ one: sql`1` })
				.from(cards)
				.innerJoin(cardAssignees, eq(cardAssignees.cardId, cards.id))
				.where(and(eq(cards.boardId, boards.id), inUnit(cardAssignees.principalId, unit)))
		)
	)!;
}

/**
 * The card-listed condition against an arbitrary `cards` reference, so
 * docListedWhere can reuse it under an alias (hence the structural column
 * subset — an aliased table carries a different branded name). The board leg
 * mirrors boardListedWhere; its assignee test needs its own cards alias
 * because the expression may already sit inside a query over `cards`.
 */
type CardsRef = { id: AnyColumn; visibility: AnyColumn; createdBy: AnyColumn; boardId: AnyColumn };
function cardListedExpr(db: Db, unit: string[], c: CardsRef): SQL {
	const bc = alias(cards, 'listed_board_cards');
	return or(
		eq(c.visibility, 'public'),
		inUnit(c.createdBy, unit),
		exists(
			db
				.select({ one: sql`1` })
				.from(cardAssignees)
				.where(and(eq(cardAssignees.cardId, c.id), inUnit(cardAssignees.principalId, unit)))
		),
		exists(
			db
				.select({ one: sql`1` })
				.from(boards)
				.where(
					and(
						eq(boards.id, c.boardId),
						or(
							eq(boards.visibility, 'public'),
							inUnit(boards.createdBy, unit),
							exists(
								db
									.select({ one: sql`1` })
									.from(bc)
									.innerJoin(cardAssignees, eq(cardAssignees.cardId, bc.id))
									.where(and(eq(bc.boardId, boards.id), inUnit(cardAssignees.principalId, unit)))
							)
						)
					)
				)
		)
	)!;
}

/** WHERE fragment selecting cards that appear in the viewer's lists and search. */
export function cardListedWhere(db: Db, unit: string[]): SQL {
	return cardListedExpr(db, unit, cards);
}

/**
 * WHERE fragment selecting standalone docs for lists and search. The kind
 * guard is part of the fragment on purpose: card docs carry NULL visibility
 * (they inherit their card's), so a bare visibility test would silently drop
 * them — self-guarding beats a predicate that lies in mixed-kind queries.
 * Transitive: a doc linked to a listed card is listed (its board included).
 */
export function docListedWhere(db: Db, unit: string[]): SQL {
	const lc = alias(cards, 'listed_linking_cards');
	return and(
		eq(docs.kind, 'standalone'),
		or(
			eq(docs.visibility, 'public'),
			inUnit(docs.createdBy, unit),
			exists(
				db
					.select({ one: sql`1` })
					.from(cardDocLinks)
					.innerJoin(lc, eq(lc.id, cardDocLinks.cardId))
					.where(and(eq(cardDocLinks.docId, docs.id), cardListedExpr(db, unit, lc)))
			)
		)
	)!;
}

/** Per-row Listed check for JS-side filters (backlinks, feed rows). */
export function isCardListed(db: Db, unit: string[], card: Card): boolean {
	if (card.visibility === 'public' || unit.includes(card.createdBy)) return true;
	if (isAssignedTo(db, unit, card.id)) return true;
	if (!card.boardId) return false;
	const board = boardById(db, card.boardId);
	if (!board) return false;
	if (board.visibility === 'public' || unit.includes(board.createdBy)) return true;
	return isAssignedOnBoard(db, unit, board.id);
}

export function isBoardListed(db: Db, unit: string[], board: Board): boolean {
	if (board.visibility === 'public' || unit.includes(board.createdBy)) return true;
	return isAssignedOnBoard(db, unit, board.id);
}

export function isDocListed(db: Db, unit: string[], doc: Doc): boolean {
	if (doc.kind === 'card') {
		const card = db.select().from(cards).where(eq(cards.docId, doc.id)).get();
		if (!card) return unit.includes(doc.createdBy);
		return isCardListed(db, unit, card);
	}
	if (doc.visibility === 'public' || unit.includes(doc.createdBy)) return true;
	return linkingCards(db, doc.id).some((card) => isCardListed(db, unit, card));
}

/**
 * Instance administration (user management, settings, invites) — distinct from
 * canAdminister, which is per-object ownership. Agents inherit their owner's
 * role, consistent with acting on the owner's credentials everywhere else.
 */
export function isInstanceAdmin(db: Db, actor: Actor): boolean {
	if (actor.kind === 'human') return actor.role !== 'user';
	const owner = db
		.select({ role: principals.role })
		.from(principals)
		.where(eq(principals.id, actor.ownerId!))
		.get();
	return owner !== undefined && owner.role !== 'user';
}

export function assertInstanceAdmin(db: Db, actor: Actor): void {
	if (!isInstanceAdmin(db, actor)) throw new ForbiddenError('instance admin required');
}
