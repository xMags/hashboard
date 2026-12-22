import { db } from '$lib/server/db';
import { listBoards } from '$lib/server/services/boards';
import { listLooseCards } from '$lib/server/services/cards';
import { listRecentDocs } from '$lib/server/services/docs';
import { boardView, principalView } from '$lib/server/views';
import type { LayoutServerLoad } from './$types';

/** What the search window offers before anything is typed. */
const RECENT_DOCS = 5;

/**
 * Everything the shell needs, on every signed-in page: who you are, and the
 * rail.
 *
 * The rail's inbox count is a real read rather than estimates, which is affordable
 * because they are the same visibility-filtered queries the pages themselves
 * run against a local SQLite file. Showing "Inbox 3" and then opening an inbox
 * with two cards in it is the kind of small lie that makes an app feel
 * untrustworthy.
 */
export const load: LayoutServerLoad = ({ locals }) => {
	// Anonymous browsers reach this layout only for the link-shared resource
	// pages (the hooks gate bounds them to /boards|cards|docs/:id). The shell
	// then renders signed-out chrome (no rail, no identity), and the page's
	// own load decides whether the resource answers or bounces to sign-in.
	const actor = locals.actor;
	if (!actor) return { me: null, meUsername: null, rail: null };

	const boards = listBoards(db, actor);
	const looseCards = listLooseCards(db, actor);

	return {
		me: principalView(actor),
		// The sign-in service's username, for the account's own pages only: it
		// stays out of PrincipalView so the directory every viewer (and every
		// shared page) receives does not carry it.
		meUsername: actor.externalUsername,
		rail: {
			boards: boards.map(boardView),
			inboxCount: looseCards.length,
			recentDocs: listRecentDocs(db, actor, RECENT_DOCS)
		}
	};
};
