import { cardViews } from '$lib/server/card-summary';
import { routes, type Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { NotFoundError } from '$lib/server/errors';
import { viewerOrGuest } from '$lib/server/guard';
import { canAdminister, canWriteBoard, household } from '$lib/server/services/access';
import { getBoard } from '$lib/server/services/boards';
import { listBoardCards } from '$lib/server/services/cards';
import { listColumns } from '$lib/server/services/columns';
import { listLabels } from '$lib/server/services/labels';
import { listPrincipals, listPrincipalsById } from '$lib/server/services/principals';
import { boardView, columnView, labelView, principalDirectory } from '$lib/server/views';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, params, url }) => {
	// Link-shareable page: anonymous visitors run as Guest (see cards/[id]).
	const viewer = locals.actor;
	const actor = viewerOrGuest(locals);

	let board;
	try {
		board = getBoard(db, actor, params.id);
	} catch (e) {
		// A private board the actor cannot see throws NotFound, deliberately —
		// the answer must not distinguish "does not exist" from "not yours".
		if (e instanceof NotFoundError) {
			if (!viewer) redirect(303, `/auth/login?redirectTo=${encodeURIComponent(url.pathname)}`);
			error(404, 'Board not found');
		}
		throw e;
	}

	const columns = listColumns(db, actor, board.id);
	// Board grants cascade to every card on it — placement is publication to
	// the board's audience — so this list is deliberately unfiltered.
	const cards = listBoardCards(db, actor, board.id);
	const unit = household(db, actor);

	const memberIds = new Set<string>();
	const views = cardViews(db, actor, cards);
	for (const card of views) for (const id of card.assigneeIds) memberIds.add(id);

	// Anonymous payloads carry only what the board renders: assignees and card
	// creators for the avatar chips, the labels its cards actually use.
	const principals = viewer
		? principalDirectory(listPrincipals(db))
		: principalDirectory(
				listPrincipalsById(db, [board.createdBy, ...memberIds, ...views.map((c) => c.createdBy)])
			);
	const usedLabelIds = new Set(views.flatMap((c) => c.labelIds));
	const labels = Object.fromEntries(
		listLabels(db)
			.filter((l) => viewer !== null || usedLabelIds.has(l.id))
			.map((l) => [l.id, labelView(l)])
	);

	return {
		crumbs: [{ label: 'Boards', href: routes.overview() }, { label: board.name }] satisfies Crumb[],
		board: boardView(board),
		columns: columns.map(columnView),
		cards: views,
		memberIds: [...memberIds],
		canWrite: canWriteBoard(db, unit, board),
		canAdminister: canAdminister(unit, board.createdBy),
		labels,
		principals
	};
};
