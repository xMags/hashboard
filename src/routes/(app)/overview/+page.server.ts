import { cardViews } from '$lib/server/card-summary';
import type { Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { listArchivedBoards, listBoards } from '$lib/server/services/boards';
import {
	listArchivedCards,
	listAssignees,
	listBoardCards,
	listCardsAssignedTo,
	listLooseCards
} from '$lib/server/services/cards';
import { listColumns } from '$lib/server/services/columns';
import { listDocs } from '$lib/server/services/docs';
import { recentFeed } from '$lib/server/services/feed';
import { listLabels } from '$lib/server/services/labels';
import { listPrincipals } from '$lib/server/services/principals';
import { listTokens } from '$lib/server/services/tokens';
import { docView, feedItemView, labelView, principalDirectory } from '$lib/server/views';
import { actorOrRedirect } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

const FEED_LIMIT = 20;
const FEED_MAX = 200;
const DOC_PREVIEW = 5;
/** The board card's preview shows four column bars; more would be noise. */
const MINICOL_BARS = 4;

export const load: PageServerLoad = ({ locals, url }) => {
	const actor = actorOrRedirect(locals);

	const boards = listBoards(db, actor).map((board) => {
		const columns = listColumns(db, actor, board.id);
		const cards = listBoardCards(db, actor, board.id);
		const assigneeIds = new Set<string>();
		for (const card of cards) {
			for (const id of listAssignees(db, actor, card.id)) assigneeIds.add(id);
		}
		return {
			id: board.id,
			name: board.name,
			description: board.description,
			visibility: board.visibility,
			cardCount: cards.length,
			// Card counts per column, for the four-bar shape preview. It reads
			// as "this is a board" at a glance without a screenshot.
			columnCounts: columns
				.slice(0, MINICOL_BARS)
				.map((column) => cards.filter((card) => card.columnId === column.id).length),
			memberIds: [...assigneeIds]
		};
	});

	const inbox = cardViews(db, actor, listLooseCards(db, actor));

	// Cards assigned to the signed-in principal itself; the agents aside
	// already accounts for the household's other members.
	const myWork = cardViews(db, actor, listCardsAssignedTo(db, actor, actor.id));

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

	const allDocs = listDocs(db, actor);
	const feedLimit = Math.min(
		Math.max(Number(url.searchParams.get('activity')) || FEED_LIMIT, FEED_LIMIT),
		FEED_MAX
	);
	const feed = recentFeed(db, actor, feedLimit);

	// Agents in the actor's household, with the prefix of a live token each —
	// enough to recognise which credential is which without revealing one.
	const ownerId = actor.kind === 'agent' ? actor.ownerId : actor.id;
	const principals = listPrincipals(db);
	const tokens = listTokens(db, actor).filter((t) => !t.revokedAt);
	const agents = principals
		.filter((p) => p.kind === 'agent' && p.ownerId === ownerId)
		.map((agent) => ({
			id: agent.id,
			displayName: agent.displayName,
			ownerName: principals.find((p) => p.id === agent.ownerId)?.displayName ?? 'unknown',
			assignedCount: listCardsAssignedTo(db, actor, agent.id).length,
			tokenCount: tokens.filter((t) => t.principalId === agent.id).length
		}));

	return {
		crumbs: [{ label: 'Overview' }] satisfies Crumb[],
		boards,
		inbox,
		myWork,
		archivedBoards,
		archivedLoose,
		docs: allDocs.slice(0, DOC_PREVIEW).map(docView),
		docTotal: allDocs.length,
		feed: feed.map(feedItemView),
		feedLimit,
		// A full window means there is probably more — recentFeed pages
		// internally, so the +1 trick is not available here.
		feedHasMore: feed.length === feedLimit,
		agents,
		labels: Object.fromEntries(listLabels(db).map((l) => [l.id, labelView(l)])),
		principals: principalDirectory(principals)
	};
};
