import { describe, expect, it } from 'vitest';
import { apiTokens } from '../db/schema';
import { testDb } from '../db/testing';
import { ForbiddenError } from '../errors';
import { createAgent, ensureHumanFromOidc } from './principals';
import { issueToken, listTokens, revokeToken, verifyToken } from './tokens';

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	const bob = ensureHumanFromOidc(db, {
		subject: 'bob',
		email: 'bob@example.com',
		displayName: 'Bob'
	});
	const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
	return { db, alice, bob, agent };
}

describe('issueToken / verifyToken', () => {
	it('round-trips a token to its principal and stores only a hash', () => {
		const { db, alice } = setup();
		const { raw } = issueToken(db, alice, { name: 'cli' });
		expect(raw.startsWith('hb_')).toBe(true);
		expect(db.select().from(apiTokens).get()?.tokenHash).not.toContain(raw);
		expect(verifyToken(db, raw)?.id).toBe(alice.id);
	});

	it('never hands the hash back', () => {
		const { db, alice } = setup();
		const { token } = issueToken(db, alice, { name: 'cli' });
		expect(token).not.toHaveProperty('tokenHash');
		expect(listTokens(db, alice)).toEqual([token]);
	});

	it('allows issuing for an owned agent but not across households', () => {
		const { db, alice, bob, agent } = setup();
		const { raw } = issueToken(db, alice, { principalId: agent.id, name: 'agent token' });
		expect(verifyToken(db, raw)?.id).toBe(agent.id);
		expect(() => issueToken(db, bob, { principalId: agent.id, name: 'sneaky' })).toThrowError(
			ForbiddenError
		);
	});

	it('rejects revoked, expired, and unknown tokens', () => {
		const { db, alice, bob } = setup();
		const { raw, token } = issueToken(db, alice, { name: 'doomed' });
		expect(() => revokeToken(db, bob, token.id)).toThrowError(ForbiddenError);
		revokeToken(db, alice, token.id);
		expect(verifyToken(db, raw)).toBeNull();
		const expired = issueToken(db, alice, {
			name: 'expired',
			expiresAt: new Date(Date.now() - 1000)
		});
		expect(verifyToken(db, expired.raw)).toBeNull();
		expect(verifyToken(db, 'hb_not-a-real-token')).toBeNull();
	});
});
