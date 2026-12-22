import { and, eq, gte } from 'drizzle-orm';
import { alias } from 'drizzle-orm/sqlite-core';
import type { BoardWork } from '$lib/types';
import type { Db } from './db/client';
import { activity, cards, docs } from './db/schema';

type Tally = { cards: Set<string>; docs: Set<string>; last: Date };

/**
 * Where someone has been working since a date: how many cards and documents
 * they touched on each board, most recent board first.
 *
 * Work counts towards the board an item is on now, so filing a document moves
 * its history along with it. The caller drops boards its viewer may not see.
 */
export function recentWork(db: Db, principalId: string, since: Date): BoardWork[] {
	const tallies = new Map<string | null, Tally>();

	for (const event of eventsSince(db, principalId, since)) {
		// A card's description is a document too, but editing it is work on the card.
		const cardId = event.cardId ?? event.describedCardId;
		if (!cardId && !event.docId) continue;

		const boardId = event.cardBoardId ?? event.describedBoardId ?? event.docBoardId;
		const tally = tallies.get(boardId) ?? { cards: new Set(), docs: new Set(), last: event.at };
		tallies.set(boardId, tally);

		if (cardId) tally.cards.add(cardId);
		else tally.docs.add(event.docId!);
		if (event.at > tally.last) tally.last = event.at;
	}

	return [...tallies]
		.sort(([, a], [, b]) => b.last.getTime() - a.last.getTime())
		.map(([boardId, tally]) => ({
			boardId,
			cards: tally.cards.size,
			docs: tally.docs.size,
			lastAt: tally.last.toISOString()
		}));
}

function eventsSince(db: Db, principalId: string, since: Date) {
	const describedCards = alias(cards, 'described_cards');
	return db
		.select({
			at: activity.createdAt,
			cardId: activity.cardId,
			docId: activity.docId,
			cardBoardId: cards.boardId,
			docBoardId: docs.boardId,
			describedCardId: describedCards.id,
			describedBoardId: describedCards.boardId
		})
		.from(activity)
		.leftJoin(cards, eq(cards.id, activity.cardId))
		.leftJoin(docs, eq(docs.id, activity.docId))
		.leftJoin(describedCards, eq(describedCards.docId, activity.docId))
		.where(and(eq(activity.actorId, principalId), gte(activity.createdAt, since)))
		.all();
}
