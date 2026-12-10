import { eq, ne } from 'drizzle-orm';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import type { Db } from '../db/client';
import { localCredentials, principals } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { hashPassword } from '../passwords';
import { assertInstanceAdmin, type Actor } from './access';
import { validatePassword } from './local-auth';
import { revokeSessionsForPrincipal } from './sessions';

export type AdminUserView = Actor & {
	username: string | null;
	hasLocalLogin: boolean;
	hasOidc: boolean;
	hasExternal: boolean;
};

/** The admin directory: every principal plus which sign-in methods it holds. Never the hash. */
export function listUsers(db: Db, actor: Actor): AdminUserView[] {
	assertInstanceAdmin(db, actor);
	const rows = db
		.select({ principal: principals, username: localCredentials.username })
		.from(principals)
		.leftJoin(localCredentials, eq(localCredentials.principalId, principals.id))
		.where(ne(principals.id, GUEST_PRINCIPAL_ID))
		.all();
	return rows.map((r) => ({
		...r.principal,
		username: r.username,
		hasLocalLogin: r.username !== null,
		hasOidc: r.principal.oidcSubject !== null,
		hasExternal: r.principal.externalUserId !== null
	}));
}

/**
 * Promote/demote between 'user' and 'admin'. 'super' is out of reach in both
 * directions: it cannot be granted (the type excludes it) and the super
 * principal cannot be touched — the bootstrap admin is undemotable, which is
 * also what guarantees the instance always has an admin.
 */
export function setRole(
	db: Db,
	actor: Actor,
	args: { principalId: string; role: 'user' | 'admin' }
): Actor {
	assertInstanceAdmin(db, actor);
	// Guest is kind 'human' but is nobody: promoting it would make the entire
	// anonymous internet an instance admin in one UPDATE.
	if (args.principalId === GUEST_PRINCIPAL_ID) {
		throw new ValidationError('the guest principal has no role to change');
	}
	const target = db.select().from(principals).where(eq(principals.id, args.principalId)).get();
	if (!target) throw new NotFoundError('principal');
	if (target.kind !== 'human') {
		throw new ValidationError("agents have no role; they inherit their owner's");
	}
	if (target.role === 'super') throw new ForbiddenError('the superadmin cannot be modified');
	if (target.role === args.role) return target;
	return db
		.update(principals)
		.set({ role: args.role })
		.where(eq(principals.id, target.id))
		.returning()
		.get()!;
}

/**
 * Admin password reset, for locked-out local users. Requires the target to
 * already hold local credentials — creating them belongs to the target
 * (POST /api/v1/me/credentials), not to an admin picking someone's username.
 * The super's password is only resettable by the super themself: resetting a
 * password IS taking over the account, so this closes the takeover route
 * around the no-demotion rule.
 */
export function resetUserPassword(
	db: Db,
	actor: Actor,
	args: { principalId: string; newPassword: string }
): void {
	assertInstanceAdmin(db, actor);
	// Defensive: Guest can hold no credentials, so this could only ever be a
	// mistake — refuse it by name rather than by the missing-credentials error.
	if (args.principalId === GUEST_PRINCIPAL_ID) {
		throw new ValidationError('the guest principal cannot hold credentials');
	}
	const target = db.select().from(principals).where(eq(principals.id, args.principalId)).get();
	if (!target) throw new NotFoundError('principal');
	const actorOwnerId = actor.kind === 'agent' ? actor.ownerId! : actor.id;
	if (target.role === 'super' && target.id !== actorOwnerId) {
		throw new ForbiddenError('the superadmin cannot be modified');
	}
	validatePassword(args.newPassword);
	const updated = db
		.update(localCredentials)
		.set({ passwordHash: hashPassword(args.newPassword) })
		.where(eq(localCredentials.principalId, target.id))
		.returning({ principalId: localCredentials.principalId })
		.get();
	if (!updated) throw new ValidationError('target has no local credentials to reset');
	revokeSessionsForPrincipal(db, target.id);
}
