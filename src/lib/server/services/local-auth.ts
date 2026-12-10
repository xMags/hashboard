import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { localCredentials, principals } from '../db/schema';
import { ForbiddenError, ValidationError } from '../errors';
import { hashPassword, verifyPassword } from '../passwords';
import type { Actor } from './access';
import { consumeInvite } from './invites';
import { humanCount } from './principals';
import { revokeSessionsForPrincipal } from './sessions';
import { getInstanceSettings } from './settings';

// Semantic validation lives here, not in zod (the route schemas are structural
// only). Usernames are normalized to lowercase before every lookup and write.
const USERNAME_RE = /^[a-z0-9_-]{3,32}$/;

function normalizeUsername(raw: string): string {
	const username = raw.trim().toLowerCase();
	if (!USERNAME_RE.test(username)) {
		throw new ValidationError(
			'username must be 3-32 characters: lowercase letters, digits, _ or -'
		);
	}
	return username;
}

export function validatePassword(password: string): void {
	if (password.length < 8) throw new ValidationError('password must be at least 8 characters');
	if (password.length > 128) throw new ValidationError('password must be at most 128 characters');
}

function isUniqueViolation(e: unknown): boolean {
	return (e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE';
}

/**
 * Local registration. Gates, in order: while the instance has zero humans,
 * registration is always allowed and the registrant becomes the superadmin
 * (bootstrap — this is how a fresh OIDC-less instance gets its first admin);
 * afterwards the instance settings decide, with invite_only demanding a valid
 * single-use code. The whole check-and-create runs in one transaction, so two
 * racing first registrations cannot both bootstrap.
 */
export function registerLocal(
	db: Db,
	args: { username: string; password: string; displayName?: string; inviteCode?: string }
): Actor {
	const username = normalizeUsername(args.username);
	validatePassword(args.password);
	const displayName = args.displayName?.trim() || username;
	const passwordHash = hashPassword(args.password); // ~100ms of CPU — keep it outside the tx

	try {
		return db.transaction((tx) => {
			const bootstrap = humanCount(tx) === 0;
			const settings = bootstrap ? null : getInstanceSettings(tx);
			if (settings) {
				if (!settings.registrationEnabled) throw new ValidationError('registration is disabled');
				if (settings.inviteOnly && !args.inviteCode) {
					throw new ValidationError('registration is invite-only; an invite code is required');
				}
			}
			const principal = tx
				.insert(principals)
				.values({ kind: 'human', displayName, role: bootstrap ? 'super' : 'user' })
				.returning()
				.get();
			// Consume after the insert (the invite records who used it), still
			// atomically — a failed consume rolls the principal back out.
			if (settings?.inviteOnly && args.inviteCode) {
				consumeInvite(tx, args.inviteCode, principal.id);
			}
			tx.insert(localCredentials)
				.values({ principalId: principal.id, username, passwordHash })
				.run();
			return principal;
		});
	} catch (e) {
		if (isUniqueViolation(e)) throw new ValidationError('username is already taken');
		throw e;
	}
}

/**
 * What sign-in methods the instance can actually offer right now.
 *
 * The sign-in page is built as a CONTAINER, not a button: it renders the
 * methods that exist rather than a fixed pair. `loginAvailable` is "does any
 * local account exist" — offering a password field on an instance where nobody
 * has a password is a dead end that looks like a broken login.
 *
 * `bootstrap` is the zero-humans case, where registration is always open and
 * the registrant becomes the superadmin. It is the only way a fresh instance
 * with no IdP ever gets its first user, so the page must surface it.
 */
export function localAuthStatus(db: Db): {
	loginAvailable: boolean;
	registrationOpen: boolean;
	inviteRequired: boolean;
	bootstrap: boolean;
} {
	const bootstrap = humanCount(db) === 0;
	const hasCredentials =
		db.select({ principalId: localCredentials.principalId }).from(localCredentials).get() !==
		undefined;
	const settings = getInstanceSettings(db);
	return {
		loginAvailable: hasCredentials,
		registrationOpen: bootstrap || settings.registrationEnabled,
		inviteRequired: !bootstrap && settings.registrationEnabled && settings.inviteOnly,
		bootstrap
	};
}

/**
 * null on any failure — the route turns it into one generic message so
 * responses don't reveal whether the username exists. The dummy hash on the
 * unknown-username path keeps the timing profile flat for the same reason.
 */
export function verifyLocalLogin(
	db: Db,
	args: { username: string; password: string }
): Actor | null {
	const username = args.username.trim().toLowerCase();
	const creds = db
		.select()
		.from(localCredentials)
		.where(eq(localCredentials.username, username))
		.get();
	if (!creds) {
		hashPassword(args.password);
		return null;
	}
	if (!verifyPassword(args.password, creds.passwordHash)) return null;
	return db.select().from(principals).where(eq(principals.id, creds.principalId)).get() ?? null;
}

/** Self-service password change; logs out every session (the route re-issues one). */
export function changeOwnPassword(
	db: Db,
	actor: Actor,
	args: { currentPassword: string; newPassword: string }
): void {
	const creds = db
		.select()
		.from(localCredentials)
		.where(eq(localCredentials.principalId, actor.id))
		.get();
	if (!creds) throw new ValidationError('no local credentials on this account');
	if (!verifyPassword(args.currentPassword, creds.passwordHash)) {
		throw new ForbiddenError('current password is incorrect');
	}
	validatePassword(args.newPassword);
	db.update(localCredentials)
		.set({ passwordHash: hashPassword(args.newPassword) })
		.where(eq(localCredentials.principalId, actor.id))
		.run();
	revokeSessionsForPrincipal(db, actor.id);
}

/** Linking, direction 1: give a credential-less human (typically OIDC-provisioned) a local login. */
export function setupLocalCredentials(
	db: Db,
	actor: Actor,
	args: { username: string; password: string }
): void {
	if (actor.kind !== 'human') {
		throw new ValidationError('agents authenticate with API tokens, not passwords');
	}
	const username = normalizeUsername(args.username);
	validatePassword(args.password);
	const existing = db
		.select({ principalId: localCredentials.principalId })
		.from(localCredentials)
		.where(eq(localCredentials.principalId, actor.id))
		.get();
	if (existing) {
		throw new ValidationError('local credentials already exist; use the password change flow');
	}
	try {
		db.insert(localCredentials)
			.values({ principalId: actor.id, username, passwordHash: hashPassword(args.password) })
			.run();
	} catch (e) {
		if (isUniqueViolation(e)) throw new ValidationError('username is already taken');
		throw e;
	}
}

/** Unlink local login. Guarded: the account must keep at least one way in. */
export function removeLocalCredentials(db: Db, actor: Actor): void {
	if (!actor.oidcSubject && !actor.externalUserId) {
		throw new ValidationError('cannot remove the only sign-in method; link an OIDC identity first');
	}
	const result = db
		.delete(localCredentials)
		.where(eq(localCredentials.principalId, actor.id))
		.returning({ principalId: localCredentials.principalId })
		.get();
	if (!result) throw new ValidationError('no local credentials on this account');
}
