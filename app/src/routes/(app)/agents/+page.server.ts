import { db } from '$lib/server/db';
import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import { listCardsAssignedTo } from '$lib/server/services/cards';
import { listPrincipals } from '$lib/server/services/principals';
import { listTokens } from '$lib/server/services/tokens';
import { principalView } from '$lib/server/views';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);

	// An agent belongs to a household, and so does this page. Listing every
	// agent on the instance would expose other people's automation.
	const ownerId = actor.kind === 'agent' ? actor.ownerId : actor.id;
	const principals = listPrincipals(db);
	const tokens = listTokens(db, actor);

	return {
		crumbs: [{ label: 'Agents' }] satisfies Crumb[],
		owner: principals.find((p) => p.id === ownerId)?.displayName ?? 'you',
		agents: principals
			.filter((p) => p.kind === 'agent' && p.ownerId === ownerId)
			.map((agent) => ({
				id: agent.id,
				displayName: agent.displayName,
				avatarUrl: principalView(agent).avatarUrl,
				createdAt: agent.createdAt.toISOString(),
				disabledAt: agent.disabledAt?.toISOString() ?? null,
				assigned: listCardsAssignedTo(db, actor, agent.id).map((card) => ({
					id: card.id,
					title: card.title
				})),
				activeTokens: tokens.filter((t) => t.principalId === agent.id && !t.revokedAt).length
			}))
	};
};
