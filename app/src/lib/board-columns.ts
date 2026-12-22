/**
 * How a board column shows its cards, and what a drop in it means.
 *
 * Cards are stored in one order, oldest addition first. A column of finished
 * work is more useful the other way round, so it is shown newest first and cut
 * short; the stored order stays as it is.
 */

/** Finished cards shown before "Show all". */
export const LATEST_COUNT = 20;

export type ColumnStage = 'todo' | 'doing' | 'done';

const STAGE_NAMES: Record<ColumnStage, readonly string[]> = {
	todo: ['to do', 'todo', 'next', 'up next'],
	doing: ['doing', 'in progress', 'working on'],
	done: ['done', 'complete', 'completed', 'finished', 'shipped', 'closed']
};

const STAGE_BY_NAME = new Map(
	Object.entries(STAGE_NAMES).flatMap(([stage, names]) =>
		names.map((name) => [name, stage as ColumnStage] as const)
	)
);

/** How far along a column's cards are, by the name people give it; null when it doesn't say. */
export function columnStage(name: string): ColumnStage | null {
	return STAGE_BY_NAME.get(name.trim().toLowerCase()) ?? null;
}

/** Whether a column holds finished work. */
export function isDoneColumn(name: string): boolean {
	return columnStage(name) === 'done';
}

/** The newest `limit` cards of a column in stored order, newest first. */
export function latestFirst<T>(cards: readonly T[], limit: number): T[] {
	return cards.toReversed().slice(0, limit);
}

/**
 * A step number at the start of a title: "M18.5 Fewer false alarms".
 *
 * Only the dotted form counts. A looser rule would also catch names such as
 * "AV1 decoder" or "UTF-8 file names".
 */
const NUMBERED_TITLE = /^([A-Z]{1,3}\d+(?:\.\d+)+):?\s+(\S.*)$/;

export function splitCardTitle(title: string): { number: string | null; name: string } {
	const match = NUMBERED_TITLE.exec(title);
	return match ? { number: match[1], name: match[2] } : { number: null, name: title };
}

/** The cards directly before and after a place in a column. */
export type Neighbours = { prevId: string | null; nextId: string | null };

/**
 * Turn a drop in a newest-first column into a place in the stored order.
 *
 * On screen the card above is the newer one, so the two neighbours swap. Below
 * the last card on screen there may be older ones out of sight, and the drop
 * belongs in front of those, not behind them all.
 *
 * `storedIds` is the whole column in stored order, without the dragged card.
 */
export function storedNeighbours(shown: Neighbours, storedIds: readonly string[]): Neighbours {
	const newer = shown.prevId;
	const older = shown.nextId;
	if (older || !newer) return { prevId: older, nextId: newer };

	const olderOutOfSight = storedIds[storedIds.indexOf(newer) - 1] ?? null;
	return { prevId: olderOutOfSight, nextId: newer };
}

/** Where in `storedIds` a card with these neighbours goes. */
export function insertionIndex({ prevId, nextId }: Neighbours, storedIds: readonly string[]) {
	if (nextId) return storedIds.indexOf(nextId);
	if (prevId) return storedIds.indexOf(prevId) + 1;
	return storedIds.length;
}
