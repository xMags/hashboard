import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { authenticate } from './auth';
import { createAgent, ensureHumanFromOidc } from './principals';
import { createSession } from './sessions';
import { issueToken } from './tokens';

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
	const { raw: bearer } = issueToken(db, alice, { principalId: agent.id, name: 'agent token' });
	const { raw: sessionToken } = createSession(db, alice);
	return { db, alice, agent, bearer, sessionToken };
}

describe('authenticate', () => {
	it('resolves a bearer token to the agent and a session cookie to the human', () => {
		const { db, alice, agent, bearer, sessionToken } = setup();
		expect(authenticate(db, { bearer })?.id).toBe(agent.id);
		expect(authenticate(db, { sessionToken })?.id).toBe(alice.id);
	});

	it('prefers the bearer when both are present', () => {
		const { db, agent, bearer, sessionToken } = setup();
		expect(authenticate(db, { bearer, sessionToken })?.id).toBe(agent.id);
	});

	it('does NOT fall back to the cookie when the bearer is invalid', () => {
		const { db, sessionToken } = setup();
		expect(authenticate(db, { bearer: 'hb_wrong', sessionToken })).toBeNull();
	});

	it('returns null with no credentials', () => {
		const { db } = setup();
		expect(authenticate(db, {})).toBeNull();
	});
});
