import type { Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { actorOrRedirect } from '$lib/server/guard';
import { recentWork } from '$lib/server/recent-work';
import { listBoards } from '$lib/server/services/boards';
import { listCardsAssignedTo, unfinishedCards } from '$lib/server/services/cards';
import { listPrincipals } from '$lib/server/services/principals';
import { listTokens } from '$lib/server/services/tokens';
import { principalView, tokenView } from '$lib/server/views';
import type { PageServerLoad } from './$types';

const WEEK_MS = 7 * 24 * 60 * 60 * 1000;

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);

	// Only the viewer's own household: other people's agents are theirs to see.
	const ownerId = actor.kind === 'agent' ? actor.ownerId : actor.id;
	const agents = listPrincipals(db).filter((p) => p.kind === 'agent' && p.ownerId === ownerId);

	const allTokens = listTokens(db, actor).map(tokenView);
	const boardIds = new Set(listBoards(db, actor).map((board) => board.id));
	const weekAgo = new Date(Date.now() - WEEK_MS);

	return {
		crumbs: [{ label: 'Agents' }] satisfies Crumb[],
		agents: agents.map((agent) => {
			const tokens = allTokens.filter((token) => token.principalId === agent.id);
			const assigned = listCardsAssignedTo(db, actor, agent.id);

			return {
				id: agent.id,
				displayName: agent.displayName,
				avatarUrl: principalView(agent).avatarUrl,
				disabledAt: agent.disabledAt?.toISOString() ?? null,
				lastActiveAt: tokens.reduce<string | null>(
					(latest, { lastUsedAt }) =>
						lastUsedAt && (!latest || lastUsedAt > latest) ? lastUsedAt : latest,
					null
				),
				tokens,
				assigned: unfinishedCards(db, assigned).map(({ id, title, boardId }) => ({
					id,
					title,
					boardId
				})),
				// Deactivating takes it off finished cards too.
				assignedTotal: assigned.length,
				work: recentWork(db, agent.id, weekAgo).filter(
					({ boardId }) => boardId === null || boardIds.has(boardId)
				)
			};
		})
	};
};
