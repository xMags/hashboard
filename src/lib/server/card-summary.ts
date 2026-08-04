import { eq, inArray, sql } from 'drizzle-orm';
import type { CardView } from '$lib/types';
import type { Db } from './db/client';
import { cardAssignees, cardLabels, comments, docs } from './db/schema';
import type { Actor, Card } from './services/access';
import { cardView } from './views';

/**
 * Build the card payload a board or list needs, for a whole set of cards at
 * once.
 *
 * Batched rather than per-card on purpose. The obvious shape — call
 * `listCardLabels`, `listAssignees` and `listCardComments` inside a loop —
 * re-runs the card's access check once per lookup, so a board of forty cards
 * costs a few hundred queries. Every card here has already been returned by an
 * access-filtered read, so the joins below can be plain.
 *
 * `hasDescription` and `commentCount` are read rather than assumed: they drive
 * the two small icons on a card, and a card that claims a description it does
 * not have is a card you open for nothing.
 */
export function cardViews(db: Db, _actor: Actor, cards: Card[]): CardView[] {
	if (cards.length === 0) return [];
	const ids = cards.map((c) => c.id);

	const labelsByCard = new Map<string, string[]>();
	for (const row of db.select().from(cardLabels).where(inArray(cardLabels.cardId, ids)).all()) {
		const list = labelsByCard.get(row.cardId) ?? [];
		list.push(row.labelId);
		labelsByCard.set(row.cardId, list);
	}

	const assigneesByCard = new Map<string, string[]>();
	for (const row of db
		.select()
		.from(cardAssignees)
		.where(inArray(cardAssignees.cardId, ids))
		.all()) {
		const list = assigneesByCard.get(row.cardId) ?? [];
		list.push(row.principalId);
		assigneesByCard.set(row.cardId, list);
	}

	const commentCounts = new Map<string, number>();
	for (const row of db
		.select({ cardId: comments.cardId, n: sql<number>`count(*)` })
		.from(comments)
		.where(inArray(comments.cardId, ids))
		.groupBy(comments.cardId)
		.all()) {
		if (row.cardId) commentCounts.set(row.cardId, row.n);
	}

	// A card's description is its doc; "has one" means the body is non-empty,
	// not that the row exists — every card gets a doc row the moment it is
	// created, so existence would leave the icon permanently on.
	const nonEmptyDocs = new Set(
		db
			.select({ id: docs.id, content: docs.content })
			.from(docs)
			.where(
				inArray(
					docs.id,
					cards.map((c) => c.docId)
				)
			)
			.all()
			.filter((doc) => doc.content.trim().length > 0)
			.map((doc) => doc.id)
	);

	return cards.map((card) =>
		cardView(card, {
			labelIds: labelsByCard.get(card.id) ?? [],
			assigneeIds: assigneesByCard.get(card.id) ?? [],
			commentCount: commentCounts.get(card.id) ?? 0,
			hasDescription: nonEmptyDocs.has(card.docId)
		})
	);
}

/** The same payload for a single card, when a page already has just the one. */
export function singleCardView(db: Db, actor: Actor, card: Card): CardView {
	return cardViews(db, actor, [card])[0];
}

/** Comment count for one card, for pages that show the card on its own. */
export function commentCountFor(db: Db, cardId: string): number {
	return (
		db
			.select({ n: sql<number>`count(*)` })
			.from(comments)
			.where(eq(comments.cardId, cardId))
			.get()?.n ?? 0
	);
}
