import { db } from '$lib/server/db';
import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import { household } from '$lib/server/services/access';
import { listPrincipals } from '$lib/server/services/principals';
import { listTokens } from '$lib/server/services/tokens';
import { principalView } from '$lib/server/views';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);
	const unit = household(db, actor);
	const principals = listPrincipals(db);

	return {
		crumbs: [{ label: 'API tokens' }] satisfies Crumb[],
		// Only the household's own tokens, and never the token itself — the
		// service stores a hash, and the raw value was shown once at creation.
		tokens: listTokens(db, actor)
			.map((token) => ({
				id: token.id,
				name: token.name,
				principalId: token.principalId,
				createdAt: token.createdAt.toISOString(),
				lastUsedAt: token.lastUsedAt ? token.lastUsedAt.toISOString() : null,
				expiresAt: token.expiresAt ? token.expiresAt.toISOString() : null,
				revokedAt: token.revokedAt ? token.revokedAt.toISOString() : null
			}))
			.sort((a, b) => b.createdAt.localeCompare(a.createdAt)),
		// Who a token can be issued for: yourself and the agents you own.
		bearers: principals.filter((p) => unit.includes(p.id)).map(principalView)
	};
};
