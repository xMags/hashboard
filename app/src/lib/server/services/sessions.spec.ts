import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { sessions } from '../db/schema';
import { testDb } from '../db/testing';
import { ValidationError } from '../errors';
import { createAgent, ensureHumanFromOidc } from './principals';
import { createSession, SESSION_TTL_MS, revokeSessionByToken, verifySession } from './sessions';

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	return { db, alice };
}

describe('sessions', () => {
	it('round-trips a session token to its human and stores only a hash', () => {
		const { db, alice } = setup();
		const { raw, session } = createSession(db, alice);
		expect(raw.startsWith('hbs_')).toBe(true);
		expect(session.tokenHash).not.toContain(raw);
		expect(verifySession(db, raw)?.id).toBe(alice.id);
	});

	it('refuses sessions for agents', () => {
		const { db, alice } = setup();
		const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
		expect(() => createSession(db, agent)).toThrowError(ValidationError);
	});

	it('rejects expired sessions and deletes the row', () => {
		const { db, alice } = setup();
		const { raw, session } = createSession(db, alice);
		db.update(sessions)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(sessions.id, session.id))
			.run();
		expect(verifySession(db, raw)).toBeNull();
		expect(db.select().from(sessions).where(eq(sessions.id, session.id)).get()).toBeUndefined();
	});

	it('renews the expiry once less than half the TTL remains', () => {
		const { db, alice } = setup();
		const { raw, session } = createSession(db, alice);
		const nearExpiry = new Date(Date.now() + SESSION_TTL_MS / 4);
		db.update(sessions).set({ expiresAt: nearExpiry }).where(eq(sessions.id, session.id)).run();
		expect(verifySession(db, raw)?.id).toBe(alice.id);
		const renewed = db.select().from(sessions).where(eq(sessions.id, session.id)).get()!;
		expect(renewed.expiresAt.getTime()).toBeGreaterThan(nearExpiry.getTime());
	});

	it('revokes by token and sweeps expired rows on the next login', () => {
		const { db, alice } = setup();
		const { raw } = createSession(db, alice);
		revokeSessionByToken(db, raw);
		expect(verifySession(db, raw)).toBeNull();

		const stale = createSession(db, alice);
		db.update(sessions)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.where(eq(sessions.id, stale.session.id))
			.run();
		createSession(db, alice); // login sweeps
		expect(
			db.select().from(sessions).where(eq(sessions.id, stale.session.id)).get()
		).toBeUndefined();
	});
});
