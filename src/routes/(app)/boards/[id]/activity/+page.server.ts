import { routes, type Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { NotFoundError } from '$lib/server/errors';
import { actorOrRedirect } from '$lib/server/guard';
import { boardFeed } from '$lib/server/services/activity';
import { getBoard } from '$lib/server/services/boards';
import { enrichFeed } from '$lib/server/services/feed';
import { listPrincipals } from '$lib/server/services/principals';
import { feedItemView, principalDirectory } from '$lib/server/views';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

const PAGE = 50;
const MAX = 500;

export const load: PageServerLoad = ({ locals, params, url }) => {
	const actor = actorOrRedirect(locals);

	let board;
	try {
		board = getBoard(db, actor, params.id);
	} catch (e) {
		if (e instanceof NotFoundError) error(404, 'Board not found');
		throw e;
	}

	// Paging is a growing ?limit=, matching the API's convention — no cursors
	// in v1. The +1 row answers "is there more" without a count query.
	const limit = Math.min(Math.max(Number(url.searchParams.get('limit')) || PAGE, PAGE), MAX);
	const rows = boardFeed(db, board.id, limit + 1);

	return {
		crumbs: [
			{ label: 'Boards', href: routes.overview() },
			{ label: board.name, href: routes.board(board.id) },
			{ label: 'Activity' }
		] satisfies Crumb[],
		board: { id: board.id, name: board.name },
		feed: enrichFeed(db, actor, rows.slice(0, limit)).map(feedItemView),
		hasMore: rows.length > limit,
		limit,
		principals: principalDirectory(listPrincipals(db))
	};
};
