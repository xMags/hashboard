import { eq, lt } from 'drizzle-orm';
import type { Db } from '../db/client';
import { principals, sessions } from '../db/schema';
import { ValidationError } from '../errors';
import { generateSecret, hashSecret } from '../secrets';
import type { Actor } from './access';

export type Session = typeof sessions.$inferSelect;

export const SESSION_COOKIE = 'hb_session';
export const SESSION_TTL_MS = 30 * 24 * 60 * 60 * 1000;
// Renew when less than half the TTL remains; touch last_used_at at most hourly
// so routine page loads don't write on every request.
const RENEW_BELOW_MS = SESSION_TTL_MS / 2;
const TOUCH_INTERVAL_MS = 60 * 60 * 1000;

/** Humans only — agents authenticate with API tokens. Sweeps expired rows. */
export function createSession(db: Db, principal: Actor): { raw: string; session: Session } {
	if (principal.kind !== 'human') {
		throw new ValidationError('sessions are for humans; agents use API tokens');
	}
	db.delete(sessions).where(lt(sessions.expiresAt, new Date())).run();
	const raw = generateSecret('hbs_');
	const session = db
		.insert(sessions)
		.values({
			principalId: principal.id,
			tokenHash: hashSecret(raw),
			expiresAt: new Date(Date.now() + SESSION_TTL_MS)
		})
		.returning()
		.get();
	return { raw, session };
}

/** Resolve a session cookie to its human; renews sliding expiry as a side effect. */
export function verifySession(db: Db, raw: string): Actor | null {
	const session = db
		.select()
		.from(sessions)
		.where(eq(sessions.tokenHash, hashSecret(raw)))
		.get();
	if (!session) return null;
	const now = Date.now();
	if (session.expiresAt.getTime() <= now) {
		db.delete(sessions).where(eq(sessions.id, session.id)).run();
		return null;
	}
	const updates: Partial<{ expiresAt: Date; lastUsedAt: Date }> = {};
	if (session.expiresAt.getTime() - now < RENEW_BELOW_MS) {
		updates.expiresAt = new Date(now + SESSION_TTL_MS);
	}
	if (!session.lastUsedAt || now - session.lastUsedAt.getTime() > TOUCH_INTERVAL_MS) {
		updates.lastUsedAt = new Date(now);
	}
	if (Object.keys(updates).length > 0) {
		db.update(sessions).set(updates).where(eq(sessions.id, session.id)).run();
	}
	return db.select().from(principals).where(eq(principals.id, session.principalId)).get() ?? null;
}

/** Logout: forgets the session behind the cookie value. Unknown tokens are a no-op. */
export function revokeSessionByToken(db: Db, raw: string): void {
	db.delete(sessions)
		.where(eq(sessions.tokenHash, hashSecret(raw)))
		.run();
}

/** Log out everywhere (all devices) for one principal. */
export function revokeSessionsForPrincipal(db: Db, principalId: string): void {
	db.delete(sessions).where(eq(sessions.principalId, principalId)).run();
}
