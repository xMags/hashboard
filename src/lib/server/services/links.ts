import { and, asc, eq, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cardDocLinks, cards, docs } from '../db/schema';
import { ValidationError } from '../errors';
import { household, isCardListed, type Actor, type Card, type Doc } from './access';
import { record } from './activity';
import { getCard, getCardForWrite } from './cards';
import { getDoc, getDocForWrite } from './docs';

// Card↔document references. Distinct from ownership (cards.doc_id): a link
// says "this card is about that document", many-to-many, both sides visible.

/** Slim refs — a linked doc's content must never ride along in card payloads. */
export type DocLinkRef = Pick<Doc, 'id' | 'title' | 'visibility' | 'updatedAt'>;
export type CardLinkRef = Pick<Card, 'id' | 'title' | 'visibility' | 'boardId'>;

/**
 * Requires WRITING both endpoints (NotFound hides an unreadable one,
 * Forbidden an unwritable one). Write-both is load-bearing: a link publishes
 * the card's grants onto the doc — card link-write visitors gain doc write
 * through it — so read-gated linking would let anyone escalate read→write on
 * any readable doc by linking it to a card they control. Idempotent.
 */
export function linkDoc(db: Db, actor: Actor, args: { cardId: string; docId: string }): void {
	const card = getCardForWrite(db, actor, args.cardId);
	const doc = getDocForWrite(db, actor, args.docId);
	if (doc.kind !== 'standalone') {
		throw new ValidationError(
			'a card description cannot be linked; it already belongs to its card'
		);
	}
	db.transaction((tx) => {
		const inserted = tx
			.insert(cardDocLinks)
			.values({ cardId: args.cardId, docId: args.docId, createdBy: actor.id })
			.onConflictDoNothing()
			.returning()
			.get();
		if (!inserted) return; // already linked — no duplicate event
		record(tx, {
			actorId: actor.id,
			type: 'card.doc_linked',
			boardId: card.boardId,
			cardId: args.cardId,
			docId: args.docId,
			// Duplicated from the FK column on purpose: the column is SET NULL
			// when the doc is deleted, and the phrasing still wants the id.
			data: { docId: args.docId }
		});
	});
}

/**
 * Asserts the card only (a card writer may clean up a link whose doc has
 * since gone private — the alternative strands it forever, and unlinking
 * reveals nothing about the doc), at WRITE level: removing an attachment
 * edits the card. Idempotent.
 */
export function unlinkDoc(db: Db, actor: Actor, args: { cardId: string; docId: string }): void {
	const card = getCardForWrite(db, actor, args.cardId);
	db.transaction((tx) => {
		const deleted = tx
			.delete(cardDocLinks)
			.where(and(eq(cardDocLinks.cardId, args.cardId), eq(cardDocLinks.docId, args.docId)))
			.returning()
			.get();
		if (!deleted) return;
		record(tx, {
			actorId: actor.id,
			type: 'card.doc_unlinked',
			boardId: card.boardId,
			cardId: args.cardId,
			docId: args.docId,
			data: { docId: args.docId }
		});
	});
}

/**
 * Docs linked from a card — unfiltered on purpose: the card's grants cascade
 * to its linked docs, so whoever reads the card reads all of them. This is
 * what "share a card along with its attached documents" means.
 */
export function listCardDocs(db: Db, actor: Actor, cardId: string): DocLinkRef[] {
	getCard(db, actor, cardId);
	return db
		.select({
			id: docs.id,
			title: docs.title,
			visibility: docs.visibility,
			updatedAt: docs.updatedAt
		})
		.from(cardDocLinks)
		.innerJoin(docs, eq(docs.id, cardDocLinks.docId))
		.where(eq(cardDocLinks.cardId, cardId))
		.orderBy(asc(cardDocLinks.createdAt))
		.all();
}

/**
 * Backlinks: cards that reference a doc. Cascade flows card→doc, never
 * doc→card, so this IS a discovery surface and filters with Listed
 * semantics — a public doc's backlinks must not disclose link-* card ids,
 * because under URL-as-capability the id is the grant.
 */
export function listDocCards(db: Db, actor: Actor, docId: string): CardLinkRef[] {
	getDoc(db, actor, docId);
	const unit = household(db, actor);
	return db
		.select({ card: cards, createdAt: cardDocLinks.createdAt })
		.from(cardDocLinks)
		.innerJoin(cards, eq(cards.id, cardDocLinks.cardId))
		.where(and(eq(cardDocLinks.docId, docId), isNull(cards.archivedAt)))
		.orderBy(asc(cardDocLinks.createdAt))
		.all()
		.filter((row) => isCardListed(db, unit, row.card))
		.map(({ card }) => ({
			id: card.id,
			title: card.title,
			visibility: card.visibility,
			boardId: card.boardId
		}));
}
