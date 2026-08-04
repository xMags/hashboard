import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { isInstanceAdmin } from './access';
import { listUsers, resetUserPassword, setRole } from './admin';
import { createInvite, deleteInvite, listInvites } from './invites';
import { registerLocal, verifyLocalLogin } from './local-auth';
import { createAgent, ensureHumanFromOidc } from './principals';
import { createSession, verifySession } from './sessions';
import { getInstanceSettings, updateInstanceSettings } from './settings';

const PW = 'a-decent-password';

/** super (bootstrap) + ordinary user + one agent each. */
function setup() {
	const db = testDb();
	const root = registerLocal(db, { username: 'root', password: PW });
	updateInstanceSettings(db, root, { registrationEnabled: true });
	const user = registerLocal(db, { username: 'bob', password: PW });
	const rootAgent = createAgent(db, root, { displayName: 'Rootbot' });
	const userAgent = createAgent(db, user, { displayName: 'Bobbot' });
	return { db, root, user, rootAgent, userAgent };
}

describe('instance admin gating', () => {
	it('non-admins and their agents are refused; admins and their agents pass', () => {
		const { db, root, user, rootAgent, userAgent } = setup();
		expect(() => listUsers(db, user)).toThrow(ForbiddenError);
		expect(() => listUsers(db, userAgent)).toThrow(ForbiddenError);
		expect(listUsers(db, root).length).toBeGreaterThan(0);
		expect(listUsers(db, rootAgent).length).toBeGreaterThan(0);
	});

	it('listUsers reports roles and sign-in methods, never hashes', () => {
		const { db, root } = setup();
		ensureHumanFromOidc(db, { subject: 'sub-a', email: 'a@b.c', displayName: 'Alice' });
		const users = listUsers(db, root);
		const rootRow = users.find((u) => u.username === 'root')!;
		expect(rootRow.role).toBe('super');
		expect(rootRow.hasLocalLogin).toBe(true);
		expect(rootRow.hasOidc).toBe(false);
		const alice = users.find((u) => u.displayName === 'Alice')!;
		expect(alice.hasLocalLogin).toBe(false);
		expect(alice.hasOidc).toBe(true);
		expect(Object.keys(rootRow)).not.toContain('passwordHash');
	});
});

describe('setRole', () => {
	it('promotes and demotes between user and admin', () => {
		const { db, root, user } = setup();
		const promoted = setRole(db, root, { principalId: user.id, role: 'admin' });
		expect(promoted.role).toBe('admin');
		expect(isInstanceAdmin(db, promoted)).toBe(true);
		// A regular admin can administer too, e.g. demote themself.
		const demoted = setRole(db, promoted, { principalId: user.id, role: 'user' });
		expect(demoted.role).toBe('user');
	});

	it('the superadmin can never be modified — not even by another admin', () => {
		const { db, root, user } = setup();
		const admin = setRole(db, root, { principalId: user.id, role: 'admin' });
		expect(() => setRole(db, admin, { principalId: root.id, role: 'user' })).toThrow(
			ForbiddenError
		);
		expect(() => setRole(db, root, { principalId: root.id, role: 'user' })).toThrow(ForbiddenError);
	});

	it('agents cannot hold a role and unknown targets 404', () => {
		const { db, root, rootAgent } = setup();
		expect(() => setRole(db, root, { principalId: rootAgent.id, role: 'admin' })).toThrow(
			ValidationError
		);
		expect(() => setRole(db, root, { principalId: 'nope', role: 'admin' })).toThrow(NotFoundError);
	});
});

describe('resetUserPassword', () => {
	it('resets a local password and revokes the target sessions', () => {
		const { db, root, user } = setup();
		const { raw: sessionToken } = createSession(db, user);
		resetUserPassword(db, root, { principalId: user.id, newPassword: 'brand-new-pass' });
		expect(verifySession(db, sessionToken)).toBeNull();
		expect(verifyLocalLogin(db, { username: 'bob', password: PW })).toBeNull();
		expect(verifyLocalLogin(db, { username: 'bob', password: 'brand-new-pass' })?.id).toBe(user.id);
	});

	it("an admin cannot reset the superadmin's password (takeover guard), the super can", () => {
		const { db, root, user } = setup();
		const admin = setRole(db, root, { principalId: user.id, role: 'admin' });
		expect(() =>
			resetUserPassword(db, admin, { principalId: root.id, newPassword: 'stolen-account' })
		).toThrow(ForbiddenError);
		resetUserPassword(db, root, { principalId: root.id, newPassword: 'rotated-by-self' });
		expect(verifyLocalLogin(db, { username: 'root', password: 'rotated-by-self' })?.id).toBe(
			root.id
		);
	});

	it('requires the target to have local credentials', () => {
		const { db, root } = setup();
		const alice = ensureHumanFromOidc(db, {
			subject: 'sub-a',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		expect(() =>
			resetUserPassword(db, root, { principalId: alice.id, newPassword: 'whatever-pass' })
		).toThrow('no local credentials');
	});
});

describe('instance settings', () => {
	it('defaults to closed registration, non-invite', () => {
		const db = testDb();
		const settings = getInstanceSettings(db);
		expect(settings.registrationEnabled).toBe(false);
		expect(settings.inviteOnly).toBe(false);
	});

	it('only admins may update; toggles round-trip', () => {
		const { db, root, user } = setup();
		expect(() => updateInstanceSettings(db, user, { inviteOnly: true })).toThrow(ForbiddenError);
		const updated = updateInstanceSettings(db, root, { inviteOnly: true });
		expect(updated.inviteOnly).toBe(true);
		expect(updated.registrationEnabled).toBe(true); // untouched by the patch
	});
});

describe('invites admin', () => {
	it('only admins create and list; raw codes are never stored', () => {
		const { db, root, user } = setup();
		expect(() => createInvite(db, user)).toThrow(ForbiddenError);
		const { raw, invite } = createInvite(db, root);
		expect(raw.startsWith('hbi_')).toBe(true);
		expect(invite.codeHash).not.toContain(raw);
		const listed = listInvites(db, root);
		expect(listed.map((i) => i.id)).toContain(invite.id);
	});

	it('rejects an already-past expiry', () => {
		const { db, root } = setup();
		expect(() => createInvite(db, root, { expiresAt: new Date(Date.now() - 1) })).toThrow(
			'must be in the future'
		);
	});

	it('revokes unused invites only — used ones are the audit trail', () => {
		const { db, root } = setup();
		updateInstanceSettings(db, root, { inviteOnly: true });
		const spare = createInvite(db, root);
		deleteInvite(db, root, spare.invite.id);
		expect(() => deleteInvite(db, root, spare.invite.id)).toThrow(NotFoundError);
		const used = createInvite(db, root);
		registerLocal(db, { username: 'carol', password: PW, inviteCode: used.raw });
		expect(() => deleteInvite(db, root, used.invite.id)).toThrow('already used');
		const row = listInvites(db, root).find((i) => i.id === used.invite.id)!;
		expect(row.usedBy).not.toBeNull();
		expect(row.usedAt).not.toBeNull();
	});
});
