import { and, asc, eq, inArray, isNotNull, isNull, or, sql, exists } from 'drizzle-orm';
import { isDoneColumn } from '../../board-columns';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import type { Db } from '../db/client';
import { cardAssignees, cardLabels, cards, columns, docRevisions, docs } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { posBetween, posBetweenNeighbors } from '../pos';
import type { Visibility } from '../../types';
import {
	canAdministerCard,
	canReadCard,
	canWriteCard,
	cardListedWhere,
	household,
	isCardInsider,
	type Actor,
	type Card,
	type Doc
} from './access';
import { record } from './activity';
import { getBoard, getBoardForWrite } from './boards';
import { getColumn, type Column } from './columns';
import { getPrincipal } from './principals';

/**
 * A card and its description doc are created together: the doc is the card's
 * full-markdown body. Without columnId the card is loose (no board, own URL).
 */
export function createCard(
	db: Db,
	actor: Actor,
	args: {
		title: string;
		columnId?: string;
		visibility?: Visibility;
		dueAt?: Date;
		content?: string;
	}
): Card {
	if (!args.title.trim()) throw new ValidationError('card title must not be empty');
	// Guest may only create INTO a board it can write (a link-write board):
	// loose creation asserts nothing at all, and a Guest-authored 'public' card
	// would inject listed content into every account's search. Real actors keep
	// both freedoms.
	if (actor.id === GUEST_PRINCIPAL_ID) {
		if (!args.columnId) throw new ForbiddenError('sign in to create cards outside a shared board');
		args = { ...args, visibility: 'private' };
	}
	const column = args.columnId ? getColumn(db, actor, args.columnId) : null;
	if (column) getBoardForWrite(db, actor, column.boardId); // placement is a board edit
	return db.transaction((tx) => {
		const doc = tx
			.insert(docs)
			.values({
				kind: 'card',
				visibility: null,
				content: args.content ?? '',
				createdBy: actor.id,
				updatedBy: actor.id
			})
			.returning()
			.get();
		if (args.content) {
			tx.insert(docRevisions)
				.values({ docId: doc.id, version: 0, content: args.content, authorId: actor.id })
				.run();
		}
		const card = tx
			.insert(cards)
			.values({
				title: args.title,
				docId: doc.id,
				boardId: column?.boardId ?? null,
				columnId: column?.id ?? null,
				pos: column ? endOfColumnPos(tx, column) : null,
				// SQL DEFAULT still says 'public' (a rebuild away from changeable);
				// the real default lives here.
				visibility: args.visibility ?? 'private',
				dueAt: args.dueAt ?? null,
				createdBy: actor.id
			})
			.returning()
			.get();
		record(tx, {
			actorId: actor.id,
			type: 'card.created',
			boardId: card.boardId,
			cardId: card.id
		});
		return card;
	});
}

function endOfColumnPos(db: Db, column: Column): string {
	const last = db
		.select({ pos: cards.pos })
		.from(cards)
		.where(eq(cards.columnId, column.id))
		.orderBy(asc(cards.pos))
		.all()
		.at(-1);
	return posBetween(last?.pos ?? null, null);
}

/** NotFound both for missing cards and cards the actor cannot read. */
export function getCard(db: Db, actor: Actor, id: string): Card {
	const card = db.select().from(cards).where(eq(cards.id, id)).get();
	if (!card || !canReadCard(db, household(db, actor), card)) throw new NotFoundError('card');
	return card;
}

/** Read assert (NotFound) plus write assert (Forbidden) in one step. */
export function getCardForWrite(db: Db, actor: Actor, id: string): Card {
	const card = getCard(db, actor, id);
	if (!canWriteCard(db, household(db, actor), card)) {
		throw new ForbiddenError('you cannot edit this card');
	}
	return card;
}

export function getCardWithDoc(db: Db, actor: Actor, id: string): { card: Card; doc: Doc } {
	const card = getCard(db, actor, id);
	const doc = db.select().from(docs).where(eq(docs.id, card.docId)).get()!;
	return { card, doc };
}

/**
 * All live cards on the board, ordered by pos (caller groups by column). No
 * per-card filter on purpose: board grants cascade, so every card on a board
 * the actor can read is readable through it: placement is publication to the
 * board's audience.
 */
export function listBoardCards(db: Db, actor: Actor, boardId: string): Card[] {
	getBoard(db, actor, boardId);
	return db
		.select()
		.from(cards)
		.where(and(eq(cards.boardId, boardId), isNull(cards.archivedAt)))
		.orderBy(asc(cards.pos))
		.all();
}

/**
 * The actor's inbox: loose cards created by or assigned to the household.
 * Other people's public loose cards are discoverable via search, not here.
 */
export function listLooseCards(db: Db, actor: Actor): Card[] {
	const unit = household(db, actor);
	return db
		.select()
		.from(cards)
		.where(
			and(
				isNull(cards.boardId),
				isNull(cards.archivedAt),
				or(
					inArray(cards.createdBy, unit),
					exists(
						db
							.select({ one: sql`1` })
							.from(cardAssignees)
							.where(
								and(eq(cardAssignees.cardId, cards.id), inArray(cardAssignees.principalId, unit))
							)
					)
				)
			)
		)
		.orderBy(asc(cards.createdAt))
		.all();
}

/**
 * Archived cards for the archive panel. `boardId` scopes to one board, no
 * per-card filter there, matching listBoardCards (cascade covers the board's
 * archive too). `null` selects archived LOOSE cards, which have no container
 * to cascade from, so that branch keeps the inbox's ownership scoping;
 * dropping it would expose every archived loose card instance-wide.
 */
export function listArchivedCards(db: Db, actor: Actor, boardId: string | null): Card[] {
	if (boardId) {
		getBoard(db, actor, boardId);
		return db
			.select()
			.from(cards)
			.where(and(eq(cards.boardId, boardId), isNotNull(cards.archivedAt)))
			.orderBy(asc(cards.updatedAt))
			.all();
	}
	const unit = household(db, actor);
	return db
		.select()
		.from(cards)
		.where(
			and(
				isNull(cards.boardId),
				isNotNull(cards.archivedAt),
				or(
					inArray(cards.createdBy, unit),
					exists(
						db
							.select({ one: sql`1` })
							.from(cardAssignees)
							.where(
								and(eq(cardAssignees.cardId, cards.id), inArray(cardAssignees.principalId, unit))
							)
					)
				)
			)
		)
		.orderBy(asc(cards.updatedAt))
		.all();
}

/**
 * The card a document belongs to, if it is a card description.
 *
 * `cards.doc_id` is unique, so this is one row or none. Exists because a card
 * doc's own URL is legitimate (the rendition layer serves it), but a human
 * arriving there wants the card, not a headless editor with none of the card's
 * metadata around it.
 */
export function getCardForDoc(db: Db, actor: Actor, docId: string): Card | null {
	const card = db.select().from(cards).where(eq(cards.docId, docId)).get();
	if (!card || !canReadCard(db, household(db, actor), card)) return null;
	return card;
}

/**
 * Cards assigned to one principal that the actor can see.
 *
 * Two filters, and they are not the same one: `principalId` selects whose
 * workload this is, `cardListedWhere` selects what the ACTOR may know about.
 * Asking "what is my agent working on" must not become a way to enumerate
 * cards the agent was assigned by someone outside the household, and as a
 * discovery surface it uses Listed semantics, never `canRead` (which would
 * disclose link-* card ids, and ids are capabilities).
 */
export function listCardsAssignedTo(db: Db, actor: Actor, principalId: string): Card[] {
	const unit = household(db, actor);
	return db
		.select({ card: cards })
		.from(cards)
		.innerJoin(cardAssignees, eq(cardAssignees.cardId, cards.id))
		.where(
			and(
				eq(cardAssignees.principalId, principalId),
				isNull(cards.archivedAt),
				cardListedWhere(db, unit)
			)
		)
		.all()
		.map((row) => row.card);
}

/** Leaves out cards in a finished column: still assigned, but no longer work to do. */
export function unfinishedCards(db: Db, list: Card[]): Card[] {
	const doneColumns = new Set(
		db
			.select({ id: columns.id, name: columns.name })
			.from(columns)
			.where(inArray(columns.id, [...new Set(list.flatMap((card) => card.columnId ?? []))]))
			.all()
			.filter((column) => isDoneColumn(column.name))
			.map((column) => column.id)
	);
	return list.filter((card) => !card.columnId || !doneColumns.has(card.columnId));
}

/** Place the card in a column, between prev and next (either may be null = end). */
export function moveCard(
	db: Db,
	actor: Actor,
	id: string,
	args: { columnId: string; prevId?: string | null; nextId?: string | null }
): Card {
	const card = getCardForWrite(db, actor, id);
	// getColumn asserts board READ; a same-board reorder needs no more (an
	// assignee repositioning their card on someone's board stays possible, and
	// pos is not sensitive). Crossing boards writes structure into the target,
	// so that needs board WRITE.
	const column = getColumn(db, actor, args.columnId);
	if (column.boardId !== card.boardId) getBoardForWrite(db, actor, column.boardId);
	const neighbor = (nid: string | null | undefined): Card | null => {
		if (!nid) return null;
		const n = db.select().from(cards).where(eq(cards.id, nid)).get();
		if (!n || n.columnId !== column.id) {
			throw new ValidationError('neighbor card is not in the target column');
		}
		return n;
	};
	const prev = neighbor(args.prevId);
	const next = neighbor(args.nextId);
	return db.transaction((tx) => {
		const pos =
			prev || next
				? posBetweenNeighbors(prev?.pos ?? null, next?.pos ?? null)
				: endOfColumnPos(tx, column);
		const updated = tx
			.update(cards)
			.set({ boardId: column.boardId, columnId: column.id, pos })
			.where(eq(cards.id, id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: 'card.moved',
			boardId: column.boardId,
			cardId: id,
			data: {
				from: { boardId: card.boardId, columnId: card.columnId },
				to: { columnId: column.id }
			}
		});
		return updated;
	});
}

/** Take the card off its board entirely; it becomes a loose card. */
export function detachCard(db: Db, actor: Actor, id: string): Card {
	const card = getCardForWrite(db, actor, id);
	if (!card.boardId) return card;
	return db.transaction((tx) => {
		const updated = tx
			.update(cards)
			.set({ boardId: null, columnId: null, pos: null })
			.where(eq(cards.id, id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: 'card.moved',
			boardId: card.boardId,
			cardId: id,
			data: { from: { boardId: card.boardId, columnId: card.columnId }, to: null }
		});
		return updated;
	});
}

export function updateCard(
	db: Db,
	actor: Actor,
	id: string,
	patch: { title?: string; dueAt?: Date | null; visibility?: Visibility }
): Card {
	const card = getCardForWrite(db, actor, id);
	if (patch.title !== undefined && !patch.title.trim()) {
		throw new ValidationError('card title must not be empty');
	}
	if (patch.visibility !== undefined && patch.visibility !== card.visibility) {
		if (!canAdministerCard(db, household(db, actor), card)) {
			throw new ForbiddenError('only the creator can change card visibility');
		}
	}
	return db.transaction((tx) => {
		const updated = tx.update(cards).set(patch).where(eq(cards.id, id)).returning().get()!;
		record(tx, {
			actorId: actor.id,
			type: 'card.updated',
			boardId: card.boardId,
			cardId: id,
			data: patch
		});
		return updated;
	});
}

export function archiveCard(db: Db, actor: Actor, id: string): Card {
	return setArchived(db, actor, id, true);
}

export function unarchiveCard(db: Db, actor: Actor, id: string): Card {
	return setArchived(db, actor, id, false);
}

function setArchived(db: Db, actor: Actor, id: string, archived: boolean): Card {
	const card = getCard(db, actor, id);
	if (!canAdministerCard(db, household(db, actor), card)) {
		throw new ForbiddenError('only the creator can archive a card');
	}
	return db.transaction((tx) => {
		const updated = tx
			.update(cards)
			.set({ archivedAt: archived ? new Date() : null })
			.where(eq(cards.id, id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: archived ? 'card.archived' : 'card.unarchived',
			boardId: card.boardId,
			cardId: id
		});
		return updated;
	});
}

/**
 * Assignment doubles as sharing: assignees of a private card can see it. That
 * makes assigning a grant-minting act, one that outlives a visibility flip,
 * so it is reserved for the card's direct circle (creator household plus
 * current assignees), never for mode-derived writers: a stranger holding a
 * link-write URL must not be able to self-assign durable access.
 */
export function assignCard(db: Db, actor: Actor, cardId: string, principalId: string): void {
	const card = getCard(db, actor, cardId);
	if (!isCardInsider(db, household(db, actor), card)) {
		throw new ForbiddenError('only the creator or an assignee can assign this card');
	}
	const assignee = getPrincipal(db, principalId);
	// A deactivated agent cannot pick work up, so it must not be handed any;
	// otherwise deactivation would be undone by anyone with the API. Guest is
	// nobody: assigning it would grant every anonymous visitor insider rights.
	if (assignee.disabledAt) throw new ValidationError('that agent is deactivated');
	if (assignee.id === GUEST_PRINCIPAL_ID) {
		throw new ValidationError('the guest principal cannot be assigned');
	}
	db.transaction((tx) => {
		const inserted = tx
			.insert(cardAssignees)
			.values({ cardId, principalId, assignedBy: actor.id })
			.onConflictDoNothing()
			.returning()
			.get();
		if (!inserted) return; // already assigned
		record(tx, {
			actorId: actor.id,
			type: 'card.assigned',
			boardId: card.boardId,
			cardId,
			data: { principalId }
		});
	});
}

export function unassignCard(db: Db, actor: Actor, cardId: string, principalId: string): void {
	const card = getCard(db, actor, cardId);
	// Same circle as assignCard, with one addition: removing your own
	// household's assignment is always allowed (leaving is not a grant).
	const unit = household(db, actor);
	if (!unit.includes(principalId) && !isCardInsider(db, unit, card)) {
		throw new ForbiddenError('only the creator or an assignee can unassign this card');
	}
	db.transaction((tx) => {
		const deleted = tx
			.delete(cardAssignees)
			.where(and(eq(cardAssignees.cardId, cardId), eq(cardAssignees.principalId, principalId)))
			.returning()
			.get();
		if (!deleted) return;
		record(tx, {
			actorId: actor.id,
			type: 'card.unassigned',
			boardId: card.boardId,
			cardId,
			data: { principalId }
		});
	});
}

export function listAssignees(db: Db, actor: Actor, cardId: string): string[] {
	getCard(db, actor, cardId);
	return db
		.select({ principalId: cardAssignees.principalId })
		.from(cardAssignees)
		.where(eq(cardAssignees.cardId, cardId))
		.all()
		.map((r) => r.principalId);
}

export function addLabelToCard(db: Db, actor: Actor, cardId: string, labelId: string): void {
	const card = getCardForWrite(db, actor, cardId);
	db.transaction((tx) => {
		const inserted = tx
			.insert(cardLabels)
			.values({ cardId, labelId })
			.onConflictDoNothing()
			.returning()
			.get();
		if (!inserted) return;
		record(tx, {
			actorId: actor.id,
			type: 'card.labeled',
			boardId: card.boardId,
			cardId,
			data: { labelId }
		});
	});
}

export function removeLabelFromCard(db: Db, actor: Actor, cardId: string, labelId: string): void {
	const card = getCardForWrite(db, actor, cardId);
	db.transaction((tx) => {
		const deleted = tx
			.delete(cardLabels)
			.where(and(eq(cardLabels.cardId, cardId), eq(cardLabels.labelId, labelId)))
			.returning()
			.get();
		if (!deleted) return;
		record(tx, {
			actorId: actor.id,
			type: 'card.unlabeled',
			boardId: card.boardId,
			cardId,
			data: { labelId }
		});
	});
}

export function listCardLabels(db: Db, actor: Actor, cardId: string): string[] {
	getCard(db, actor, cardId);
	return db
		.select({ labelId: cardLabels.labelId })
		.from(cardLabels)
		.where(eq(cardLabels.cardId, cardId))
		.all()
		.map((r) => r.labelId);
}
