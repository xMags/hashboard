import { describe, expect, it } from 'vitest';
import { invites } from '../db/schema';
import { testDb } from '../db/testing';
import { ForbiddenError, ValidationError } from '../errors';
import { createInvite } from './invites';
import {
	changeOwnPassword,
	registerLocal,
	removeLocalCredentials,
	setupLocalCredentials,
	verifyLocalLogin
} from './local-auth';
import {
	ensureHumanFromExternal,
	ensureHumanFromOidc,
	createAgent,
	linkOidcSubject
} from './principals';
import { createSession, verifySession } from './sessions';
import { updateInstanceSettings } from './settings';

const PW = 'a-decent-password';

/** Bootstrap the instance: first registrant becomes the superadmin. */
function setup() {
	const db = testDb();
	const root = registerLocal(db, { username: 'root', password: PW });
	return { db, root };
}

describe('registerLocal', () => {
	it('bootstrap: the first human becomes the superadmin', () => {
		const { root } = setup();
		expect(root.role).toBe('super');
		expect(root.kind).toBe('human');
	});

	it('bootstrap happens exactly once — registration is closed by default afterwards', () => {
		const { db } = setup();
		expect(() => registerLocal(db, { username: 'second', password: PW })).toThrow(ValidationError);
	});

	it('bootstrap also applies when humans exist only via OIDC — it requires zero humans', () => {
		const db = testDb();
		ensureHumanFromOidc(db, { subject: 'sub1', email: 'a@b.c', displayName: 'Alice' });
		// An OIDC human exists, so this is NOT a fresh instance: closed by default.
		expect(() => registerLocal(db, { username: 'late', password: PW })).toThrow(
			'registration is disabled'
		);
	});

	it('open registration creates ordinary users', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true });
		const user = registerLocal(db, { username: 'bob', password: PW, displayName: 'Bob' });
		expect(user.role).toBe('user');
		expect(user.displayName).toBe('Bob');
	});

	it('displayName defaults to the username', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true });
		expect(registerLocal(db, { username: 'carol', password: PW }).displayName).toBe('carol');
	});

	it('invite-only: no code → rejected, valid code → consumed, reuse → rejected', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true, inviteOnly: true });
		expect(() => registerLocal(db, { username: 'nocode', password: PW })).toThrow('invite-only');
		const { raw } = createInvite(db, root);
		const invited = registerLocal(db, { username: 'dave', password: PW, inviteCode: raw });
		expect(invited.role).toBe('user');
		expect(() => registerLocal(db, { username: 'eve', password: PW, inviteCode: raw })).toThrow(
			'invalid, expired, or already-used'
		);
	});

	it('a failed invite consume rolls the principal back out', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true, inviteOnly: true });
		expect(() =>
			registerLocal(db, { username: 'ghost', password: PW, inviteCode: 'hbi_bogus' })
		).toThrow(ValidationError);
		// The username must still be free — the principal was not half-created.
		updateInstanceSettings(db, root, { inviteOnly: false });
		expect(registerLocal(db, { username: 'ghost', password: PW }).role).toBe('user');
	});

	it('rejects an expired invite', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true, inviteOnly: true });
		const { raw } = createInvite(db, root, { expiresAt: new Date(Date.now() + 60_000) });
		// Force expiry by editing the row (same idiom as sessions.spec).
		db.update(invites)
			.set({ expiresAt: new Date(Date.now() - 1000) })
			.run();
		expect(() => registerLocal(db, { username: 'late', password: PW, inviteCode: raw })).toThrow(
			'invalid, expired, or already-used'
		);
	});

	it('usernames are unique case-insensitively (normalized to lowercase)', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { registrationEnabled: true });
		registerLocal(db, { username: 'Frank', password: PW });
		expect(verifyLocalLogin(db, { username: 'FRANK', password: PW })).not.toBeNull();
		expect(() => registerLocal(db, { username: 'fRaNk', password: PW })).toThrow('already taken');
	});

	it('validates username shape and password length', () => {
		const db = testDb();
		expect(() => registerLocal(db, { username: 'ab', password: PW })).toThrow(ValidationError);
		expect(() => registerLocal(db, { username: 'has space', password: PW })).toThrow(
			ValidationError
		);
		expect(() => registerLocal(db, { username: 'fine', password: 'short' })).toThrow('at least 8');
	});
});

describe('verifyLocalLogin', () => {
	it('returns the principal for correct credentials', () => {
		const { db, root } = setup();
		expect(verifyLocalLogin(db, { username: 'root', password: PW })?.id).toBe(root.id);
	});

	it('returns null for a wrong password and for an unknown username', () => {
		const { db } = setup();
		expect(verifyLocalLogin(db, { username: 'root', password: 'wrong-password' })).toBeNull();
		expect(verifyLocalLogin(db, { username: 'nobody', password: PW })).toBeNull();
	});
});

describe('changeOwnPassword', () => {
	it('requires the current password', () => {
		const { db, root } = setup();
		expect(() =>
			changeOwnPassword(db, root, { currentPassword: 'wrong', newPassword: 'new-password-1' })
		).toThrow(ForbiddenError);
	});

	it('rotates the password and revokes every session', () => {
		const { db, root } = setup();
		const { raw: sessionToken } = createSession(db, root);
		changeOwnPassword(db, root, { currentPassword: PW, newPassword: 'new-password-1' });
		expect(verifySession(db, sessionToken)).toBeNull();
		expect(verifyLocalLogin(db, { username: 'root', password: PW })).toBeNull();
		expect(verifyLocalLogin(db, { username: 'root', password: 'new-password-1' })?.id).toBe(
			root.id
		);
	});

	it('rejects accounts without local credentials', () => {
		const { db } = setup();
		const oidcUser = ensureHumanFromOidc(db, {
			subject: 'sub1',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		expect(() =>
			changeOwnPassword(db, oidcUser, { currentPassword: 'x', newPassword: 'new-password-1' })
		).toThrow('no local credentials');
	});
});

describe('setupLocalCredentials / removeLocalCredentials (linking)', () => {
	it('gives an OIDC-provisioned human a local login', () => {
		const { db } = setup();
		const alice = ensureHumanFromOidc(db, {
			subject: 'sub1',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		setupLocalCredentials(db, alice, { username: 'alice', password: PW });
		expect(verifyLocalLogin(db, { username: 'alice', password: PW })?.id).toBe(alice.id);
	});

	it('refuses a second setup, agents, and taken usernames', () => {
		const { db, root } = setup();
		const alice = ensureHumanFromOidc(db, {
			subject: 'sub1',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		expect(() => setupLocalCredentials(db, alice, { username: 'root', password: PW })).toThrow(
			'already taken'
		);
		setupLocalCredentials(db, alice, { username: 'alice', password: PW });
		expect(() => setupLocalCredentials(db, alice, { username: 'alice2', password: PW })).toThrow(
			'already exist'
		);
		const agent = createAgent(db, root, { displayName: 'Rootbot' });
		expect(() => setupLocalCredentials(db, agent, { username: 'bot', password: PW })).toThrow(
			ValidationError
		);
	});

	it('refuses to remove the only sign-in method, allows it once OIDC is linked', () => {
		const { db, root } = setup();
		expect(() => removeLocalCredentials(db, root)).toThrow('only sign-in method');
		const linked = linkOidcSubject(db, root, { subject: 'root-sub', email: '' });
		removeLocalCredentials(db, linked);
		expect(verifyLocalLogin(db, { username: 'root', password: PW })).toBeNull();
	});

	it('allows removing the password when a external sign-in remains', () => {
		const db = testDb();
		const dev = ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev' });
		setupLocalCredentials(db, dev, { username: 'dev', password: PW });
		removeLocalCredentials(db, dev);
		expect(verifyLocalLogin(db, { username: 'dev', password: PW })).toBeNull();
	});
});
