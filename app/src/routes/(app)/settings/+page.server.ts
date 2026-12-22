import { sql } from 'drizzle-orm';
import { avatarUrl } from '$lib/constants';
import type { Crumb } from '$lib/routes';
import { signInAddon } from '$lib/server/auth/addon';
import { localAuthEnabled } from '$lib/server/auth/local';
import { db } from '$lib/server/db';
import { cardLabels } from '$lib/server/db/schema';
import { actorOrRedirect } from '$lib/server/guard';
import { isInstanceAdmin, type Actor } from '$lib/server/services/access';
import { listUsers } from '$lib/server/services/admin';
import { listInvites } from '$lib/server/services/invites';
import { listLabels } from '$lib/server/services/labels';
import { getInstanceSettings } from '$lib/server/services/settings';
import { listTokens } from '$lib/server/services/tokens';
import { labelView, tokenView } from '$lib/server/views';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);
	const isAdmin = isInstanceAdmin(db, actor);

	return {
		crumbs: [{ label: 'Settings' }] satisfies Crumb[],
		labels: labelsWithUsage(),
		tokens: listTokens(db, actor)
			.filter((token) => token.principalId === actor.id)
			.map(tokenView),
		people: isAdmin ? people(actor) : null,
		// Invites and registration are about password accounts, so without
		// password sign-in there is nothing for them to control.
		signUp: isAdmin && localAuthEnabled() ? signUp(actor) : null
	};
};

/**
 * Labels, most used first. The counts include cards the viewer can't see: they
 * answer "is this in use before I delete it", and give away a number only.
 */
function labelsWithUsage() {
	const usage = new Map(
		db
			.select({ labelId: cardLabels.labelId, count: sql<number>`count(*)` })
			.from(cardLabels)
			.groupBy(cardLabels.labelId)
			.all()
			.map((row) => [row.labelId, row.count])
	);
	return listLabels(db)
		.map((label) => ({ ...labelView(label), usageCount: usage.get(label.id) ?? 0 }))
		.sort((a, b) => b.usageCount - a.usageCount || a.name.localeCompare(b.name));
}

function people(actor: Actor) {
	const users = listUsers(db, actor);
	const externalName = signInAddon()?.name ?? 'another service';

	return users
		.filter((user) => user.kind === 'human')
		.map((user) => ({
			id: user.id,
			kind: user.kind,
			displayName: user.displayName,
			avatarUrl: user.avatarSha256 ? avatarUrl(user.id, user.avatarSha256) : null,
			login: user.username ?? user.email,
			role: user.role,
			hasPassword: user.hasLocalLogin,
			signsInWith: [
				...(user.hasLocalLogin ? ['a password'] : []),
				...(user.hasOidc ? ['OIDC'] : []),
				...(user.hasExternal ? [externalName] : [])
			],
			agents: users.filter((agent) => agent.ownerId === user.id).map((agent) => agent.displayName)
		}));
}

function signUp(actor: Actor) {
	const { registrationEnabled, inviteOnly } = getInstanceSettings(db);
	const names = new Map(listUsers(db, actor).map((user) => [user.id, user.displayName]));

	return {
		registrationEnabled,
		inviteOnly,
		invites: listInvites(db, actor).map((invite) => ({
			id: invite.id,
			createdAt: invite.createdAt.toISOString(),
			expiresAt: invite.expiresAt?.toISOString() ?? null,
			usedBy: invite.usedBy ? (names.get(invite.usedBy) ?? 'someone') : null,
			usedAt: invite.usedAt?.toISOString() ?? null
		}))
	};
}
