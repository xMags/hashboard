import { describeActivity } from '$lib/activity-text';
import { dayPeriod } from '$lib/format';
import { routes } from '$lib/routes';
import type { ActivityBlock, ActivityLine, FeedItemView } from '$lib/types';
import { titleInProject } from './project-summary';

/** A longer pause than this on a project starts a new block. */
export const BLOCK_GAP_MS = 60 * 60 * 1000;

/** Where an event's subject lives now. */
export type EventPlace = {
	boardId: string | null;
	/** Set when the subject is a card's description, which is work on the card. */
	describedCardId: string | null;
};

type PlacedEvent = FeedItemView & EventPlace;

type OpenBlock = { boardId: string | null; actorId: string; events: PlacedEvent[] };

/** What was done to cards, for the kinds that are told as a number of cards. */
const CARD_VERBS: Record<string, string> = {
	'card.created': 'Added',
	'card.moved': 'Moved',
	'card.archived': 'Archived',
	'card.unarchived': 'Restored',
	'card.labeled': 'Labelled',
	'card.unlabeled': 'Unlabelled'
};

const DOC_EVENTS = new Set(['doc.created', 'doc.edited', 'doc.visibility_changed']);

/**
 * Activity told project by project: one block for each stretch of work by one
 * person on one board, listing what changed rather than every save.
 *
 * Takes events newest first and returns blocks by their newest event. Work on
 * two projects at once gives two blocks, not a row for every switch.
 */
export function activityBlocks(
	items: readonly FeedItemView[],
	placeOf: (item: FeedItemView) => EventPlace
): ActivityBlock[] {
	const blocks: OpenBlock[] = [];

	for (const item of items) {
		const event = { ...item, ...placeOf(item) };
		const block = blocks.find((candidate) => continues(candidate, event));
		if (block) block.events.push(event);
		else blocks.push({ boardId: event.boardId, actorId: event.actorId, events: [event] });
	}
	return blocks.map(blockView);
}

function continues(block: OpenBlock, event: PlacedEvent): boolean {
	if (block.boardId !== event.boardId || block.actorId !== event.actorId) return false;

	const oldest = block.events[block.events.length - 1];
	return Date.parse(oldest.createdAt) - Date.parse(event.createdAt) <= BLOCK_GAP_MS;
}

function blockView({ boardId, actorId, events }: OpenBlock): ActivityBlock {
	const newest = events[0];
	const oldest = events[events.length - 1];
	const lines = Map.groupBy(events, lineKey);

	return {
		id: newest.id,
		boardId,
		actorId,
		firstAt: oldest.createdAt,
		lastAt: newest.createdAt,
		period: dayPeriod(newest.createdAt),
		lines: [...lines.values()].map(lineView)
	};
}

/** Events with the same key are one line. */
function lineKey(event: PlacedEvent): string {
	if (DOC_EVENTS.has(event.type)) return `doc|${event.subject?.id}`;
	if (event.type in CARD_VERBS) return `${event.type}|${columnMovedTo(event) ?? ''}`;
	return sentence(event);
}

function lineView(events: PlacedEvent[]): ActivityLine {
	const [event] = events;
	if (DOC_EVENTS.has(event.type)) return docLine(events);
	if (event.type in CARD_VERBS) return cardLine(events);
	return { id: event.id, text: sentence(event), href: linkTo(event), note: null, isNew: false };
}

function docLine(events: PlacedEvent[]): ActivityLine {
	const [event] = events;
	const title = event.subject?.title ?? 'Untitled';
	const isNew = events.some(({ type }) => type === 'doc.created');
	const edits = events.filter(({ type }) => type === 'doc.edited').length;

	return {
		id: event.id,
		text: event.boardId && !event.describedCardId ? titleInProject(title) : title,
		href: linkTo(event),
		note: isNew ? 'New' : editNote(edits),
		isNew
	};
}

function editNote(edits: number): string {
	if (edits === 0) return 'Sharing changed';
	return edits === 1 ? 'Edited' : `${edits} edits`;
}

function cardLine(events: PlacedEvent[]): ActivityLine {
	const [event] = events;
	const isNew = event.type === 'card.created';
	const cardCount = new Set(events.map(({ subject }) => subject?.id)).size;
	const destination = destinationOf(event);

	if (cardCount === 1) {
		return {
			id: event.id,
			text: event.subject?.title ?? 'Untitled',
			href: linkTo(event),
			note: isNew ? 'New' : `${CARD_VERBS[event.type]}${destination}`,
			isNew
		};
	}
	return {
		id: event.id,
		text: `${CARD_VERBS[event.type]} ${cardCount} cards${destination}`,
		href: null,
		note: null,
		isNew: false
	};
}

function destinationOf(event: PlacedEvent): string {
	if (event.type !== 'card.moved') return '';

	const column = columnMovedTo(event);
	if (!column) return ' off the board';
	return event.names[column] ? ` to ${event.names[column]}` : '';
}

function columnMovedTo(event: PlacedEvent): string | undefined {
	const data = event.data as { to?: { columnId?: string } | null } | null;
	return data?.to?.columnId;
}

/** Everything else, in the words the other feeds use: "Commented on Buy seeds". */
function sentence(event: PlacedEvent): string {
	const { lead, subject, tail } = describeActivity(event, 'board');
	const text = [lead, subject?.label, tail].filter(Boolean).join(' ');
	return text[0].toUpperCase() + text.slice(1);
}

function linkTo(event: PlacedEvent): ActivityLine['href'] {
	if (event.describedCardId) return routes.card(event.describedCardId);
	if (!event.subject || event.subject.type === 'board') return null;
	return event.subject.type === 'card'
		? routes.card(event.subject.id)
		: routes.doc(event.subject.id);
}
