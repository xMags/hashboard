import { groupFeed } from '$lib/activity-text';
import type { FeedItemView } from '$lib/types';
import type { Db } from './db/client';
import type { Actor } from './services/access';
import { recentFeed } from './services/feed';
import { feedItemView } from './views';

/** The most events read for one page, however few rows they fold into. */
const MAX_EVENTS = 900;

/**
 * Enough recent activity to fill `rowCount` rows.
 *
 * A burst of like events folds into one row, so a fixed number of events could
 * come out as a single line. This reads further back until the rows are there.
 */
export function homeFeed(
	db: Db,
	actor: Actor,
	rowCount: number
): { items: FeedItemView[]; hasMore: boolean } {
	for (let limit = rowCount * 2; ; limit = Math.min(limit * 3, MAX_EVENTS)) {
		const items = recentFeed(db, actor, limit).map(feedItemView);
		const rows = groupFeed(items, 'global');

		const isLastTry = items.length < limit || limit === MAX_EVENTS;
		if (rows.length <= rowCount && !isLastTry) continue;

		const shown = rows.slice(0, rowCount);
		return {
			items: shown.flatMap((row) => (row.kind === 'one' ? [row.item] : row.items)),
			hasMore: rows.length > rowCount
		};
	}
}
