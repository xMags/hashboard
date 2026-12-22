import { cardViews } from '$lib/server/card-summary';
import type { Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { homeActivity } from '$lib/server/home-feed';
import { projectSummaries } from '$lib/server/project-summary';
import { listArchivedBoards, listBoards } from '$lib/server/services/boards';
import {
	listArchivedCards,
	listCardsAssignedTo,
	listLooseCards,
	unfinishedCards
} from '$lib/server/services/cards';
import { listDocs } from '$lib/server/services/docs';
import { listLabels } from '$lib/server/services/labels';
import { listPrincipals } from '$lib/server/services/principals';
import { labelView, principalDirectory } from '$lib/server/views';
import { actorOrRedirect } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

/** Activity comes in blocks of work on one board, not in single events. */
const ACTIVITY_BLOCKS = 10;
const ACTIVITY_BLOCKS_MAX = 100;
const DOC_PREVIEW = 6;

export const load: PageServerLoad = ({ locals, url }) => {
	const actor = actorOrRedirect(locals);

	const boards = listBoards(db, actor);
	const docs = listDocs(db, actor);

	const inbox = cardViews(db, actor, listLooseCards(db, actor));

	// Cards assigned to the signed-in principal itself, not to its agents.
	const myWork = cardViews(
		db,
		actor,
		unfinishedCards(db, listCardsAssignedTo(db, actor, actor.id))
	);

	// The archive's overview corner: boards, plus loose cards (a board's own
	// archived cards live in that board's archive panel).
	const archivedBoards = listArchivedBoards(db, actor).map((b) => ({
		id: b.id,
		name: b.name,
		visibility: b.visibility
	}));
	const archivedLoose = listArchivedCards(db, actor, null).map((c) => ({
		id: c.id,
		title: c.title
	}));

	const blockCount = Math.min(
		Math.max(Number(url.searchParams.get('activity')) || ACTIVITY_BLOCKS, ACTIVITY_BLOCKS),
		ACTIVITY_BLOCKS_MAX
	);
	const activity = homeActivity(db, actor, { boards, count: blockCount });

	return {
		crumbs: [{ label: 'Home' }] satisfies Crumb[],
		projects: projectSummaries(db, boards, docs),
		inbox,
		myWork,
		archivedBoards,
		archivedLoose,
		docs: docs.slice(0, DOC_PREVIEW).map((doc) => ({
			id: doc.id,
			title: doc.title ?? 'Untitled',
			boardId: doc.boardId,
			visibility: doc.visibility,
			progress: null,
			updatedAt: doc.updatedAt.toISOString()
		})),
		activity: activity.blocks,
		moreActivity:
			activity.hasMore && blockCount < ACTIVITY_BLOCKS_MAX ? blockCount + ACTIVITY_BLOCKS : null,
		labels: Object.fromEntries(listLabels(db).map((l) => [l.id, labelView(l)])),
		principals: principalDirectory(listPrincipals(db))
	};
};
