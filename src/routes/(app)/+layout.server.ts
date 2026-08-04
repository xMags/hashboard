import { db } from '$lib/server/db';
import { isInstanceAdmin } from '$lib/server/services/access';
import { listBoards } from '$lib/server/services/boards';
import { listLooseCards } from '$lib/server/services/cards';
import { listDocs } from '$lib/server/services/docs';
import { listPrincipals } from '$lib/server/services/principals';
import { boardView, principalView } from '$lib/server/views';
import type { LayoutServerLoad } from './$types';

/**
 * Everything the shell needs, on every signed-in page: who you are, and the
 * rail.
 *
 * The rail's counts are real reads rather than estimates, which is affordable
 * because they are the same visibility-filtered queries the pages themselves
 * run against a local SQLite file. Showing "Inbox 3" and then opening an inbox
 * with two cards in it is the kind of small lie that makes an app feel
 * untrustworthy.
 */
export const load: LayoutServerLoad = ({ locals }) => {
	// Anonymous browsers reach this layout only for the link-shared resource
	// pages (the hooks gate bounds them to /boards|cards|docs/:id). The shell
	// then renders signed-out chrome — no rail, no identity — and the page's
	// own load decides whether the resource answers or bounces to sign-in.
	const actor = locals.actor;
	if (!actor) return { me: null, isAdmin: false, rail: null };

	const boards = listBoards(db, actor);
	const looseCards = listLooseCards(db, actor);
	const docs = listDocs(db, actor);

	// Agents in the actor's household — the ones that act as them. An agent
	// signed in over MCP sees its owner's agents, consistent with the household
	// being one shared view in both directions.
	const ownerId = actor.kind === 'agent' ? actor.ownerId : actor.id;
	const agents = listPrincipals(db).filter((p) => p.kind === 'agent' && p.ownerId === ownerId);

	return {
		me: principalView(actor),
		// Gates only what the RAIL renders; the admin page re-asserts on load.
		isAdmin: isInstanceAdmin(db, actor),
		rail: {
			boards: boards.map(boardView),
			inboxCount: looseCards.length,
			docCount: docs.length,
			agentCount: agents.length
		}
	};
};
