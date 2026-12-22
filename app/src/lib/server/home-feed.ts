import { inArray, or } from 'drizzle-orm';
import type { ActivityBlock, FeedItemView } from '$lib/types';
import { activityBlocks, BLOCK_GAP_MS, type EventPlace } from './activity-blocks';
import type { Db } from './db/client';
import { cards, docs } from './db/schema';
import type { Actor, Board } from './services/access';
import { recentFeed } from './services/feed';
import { feedItemView } from './views';

/** The most events read for one page, however few blocks they make. */
const MAX_EVENTS = 900;
const EVENTS_PER_BLOCK = 8;

/**
 * Enough recent activity to fill `count` blocks.
 *
 * One block can hold hundreds of events, so this reads further back until the
 * blocks are there and none of them is missing its oldest events.
 *
 * `boards` are the ones the viewer may see: work on any other is shown
 * without saying where it is.
 */
export function homeActivity(
	db: Db,
	actor: Actor,
	{ boards, count }: { boards: Board[]; count: number }
): { blocks: ActivityBlock[]; hasMore: boolean } {
	const boardIds = new Set(boards.map((board) => board.id));

	for (let limit = count * EVENTS_PER_BLOCK; ; limit = Math.min(limit * 3, MAX_EVENTS)) {
		const items = recentFeed(db, actor, limit).map(feedItemView);
		const blocks = activityBlocks(items, placesOf(db, items, boardIds));
		const shown = blocks.slice(0, count);

		const isLastTry = items.length < limit || limit >= MAX_EVENTS;
		const isFilled = blocks.length > count && shown.every((block) => isWhole(block, items));
		if (isFilled || isLastTry) return { blocks: shown, hasMore: blocks.length > count };
	}
}

/** The events read reach past the pause that ends the block. */
function isWhole(block: ActivityBlock, items: FeedItemView[]): boolean {
	const oldestRead = items[items.length - 1];
	return Date.parse(block.firstAt) - Date.parse(oldestRead.createdAt) > BLOCK_GAP_MS;
}

/** Looks up where every event's subject is now, in two queries. */
function placesOf(
	db: Db,
	items: FeedItemView[],
	boardIds: ReadonlySet<string>
): (item: FeedItemView) => EventPlace {
	const idsOf = (type: 'card' | 'doc') => [
		...new Set(items.flatMap(({ subject }) => (subject?.type === type ? [subject.id] : [])))
	];
	const docIds = idsOf('doc');

	const cardRows = db
		.select({ id: cards.id, boardId: cards.boardId, docId: cards.docId })
		.from(cards)
		.where(or(inArray(cards.id, idsOf('card')), inArray(cards.docId, docIds)))
		.all();
	const docRows = db
		.select({ id: docs.id, boardId: docs.boardId })
		.from(docs)
		.where(inArray(docs.id, docIds))
		.all();

	const boardOf = new Map([...cardRows, ...docRows].map((row) => [row.id, row.boardId]));
	const describedCards = new Map(cardRows.map((card) => [card.docId, card]));
	const visible = (id: string | null | undefined) => (id && boardIds.has(id) ? id : null);

	return ({ subject }) => {
		if (!subject) return { boardId: null, describedCardId: null };
		if (subject.type === 'board') return { boardId: visible(subject.id), describedCardId: null };

		const described = subject.type === 'doc' ? describedCards.get(subject.id) : undefined;
		return {
			boardId: visible(described?.boardId ?? boardOf.get(subject.id)),
			describedCardId: described?.id ?? null
		};
	};
}
