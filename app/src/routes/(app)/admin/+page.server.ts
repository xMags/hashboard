import { avatarUrl } from '$lib/constants';
import type { Crumb } from '$lib/routes';
import { signInAddon } from '$lib/server/auth/addon';
import { db } from '$lib/server/db';
import { actorOrRedirect } from '$lib/server/guard';
import { isInstanceAdmin } from '$lib/server/services/access';
import { listUsers } from '$lib/server/services/admin';
import { listInvites } from '$lib/server/services/invites';
import { getInstanceSettings } from '$lib/server/services/settings';
import { error } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);
	// 403, not 404: the page's existence is printed in the rail for admins and
	// is no secret; what a non-admin lacks is permission, and saying so beats
	// pretending the URL is dead.
	if (!isInstanceAdmin(db, actor)) error(403, 'Instance admin required');

	const settings = getInstanceSettings(db);
	return {
		crumbs: [{ label: 'Admin' }] satisfies Crumb[],
		// Names the sign-in add-on's accounts; a principal can still hold one
		// after the add-on is removed, hence the fallback.
		externalName: signInAddon()?.name ?? 'External',
		// A privileged projection: email and role belong on the admin directory.
		// The invite code hash never leaves the server.
		users: listUsers(db, actor).map((u) => ({
			id: u.id,
			kind: u.kind,
			displayName: u.displayName,
			avatarUrl: u.avatarSha256 ? avatarUrl(u.id, u.avatarSha256) : null,
			email: u.email,
			role: u.role,
			username: u.username,
			hasLocalLogin: u.hasLocalLogin,
			hasOidc: u.hasOidc,
			hasExternal: u.hasExternal,
			ownerId: u.ownerId,
			createdAt: u.createdAt.toISOString()
		})),
		invites: listInvites(db, actor).map((i) => ({
			id: i.id,
			createdAt: i.createdAt.toISOString(),
			expiresAt: i.expiresAt ? i.expiresAt.toISOString() : null,
			usedBy: i.usedBy,
			usedAt: i.usedAt ? i.usedAt.toISOString() : null
		})),
		settings: {
			registrationEnabled: settings.registrationEnabled,
			inviteOnly: settings.inviteOnly
		}
	};
};
