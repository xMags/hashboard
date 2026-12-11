import { existsSync, mkdtempSync, readdirSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { eq } from 'drizzle-orm';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import { principals } from '../db/schema';
import { testDb } from '../db/testing';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { assignCard, createCard, listAssignees } from './cards';
import { recentFeed } from './feed';
import { registerLocal } from './local-auth';
import { principalView } from '../views';
import {
	createAgent,
	disableAgent,
	enableAgent,
	ensureHumanFromExternal,
	ensureHumanFromOidc,
	getAvatar,
	getPrincipal,
	linkOidcSubject,
	listPrincipals,
	removeAgentAvatar,
	setAgentAvatar,
	unlinkOidcSubject
} from './principals';
import { updateInstanceSettings } from './settings';
import { issueToken, verifyToken } from './tokens';

const PW = 'a-decent-password';

function setup() {
	const db = testDb();
	const local = registerLocal(db, { username: 'root', password: PW }); // bootstrap
	return { db, local };
}

describe('ensureHumanFromOidc bootstrap', () => {
	it('the first human to sign in via OIDC becomes the superadmin', () => {
		const db = testDb();
		const first = ensureHumanFromOidc(db, { subject: 's1', email: 'a@b.c', displayName: 'Alice' });
		expect(first.role).toBe('super');
		const second = ensureHumanFromOidc(db, { subject: 's2', email: 'b@b.c', displayName: 'Bob' });
		expect(second.role).toBe('user');
		// The upsert path never touches the role.
		expect(
			ensureHumanFromOidc(db, { subject: 's2', email: 'b@b.c', displayName: 'Bob' }).role
		).toBe('user');
	});

	it('does not bootstrap when a local registration got there first (and vice versa)', () => {
		const { db } = setup(); // registerLocal bootstrapped 'root'
		const alice = ensureHumanFromOidc(db, { subject: 's1', email: 'a@b.c', displayName: 'Alice' });
		expect(alice.role).toBe('user');

		const db2 = testDb();
		const oidcRoot = ensureHumanFromOidc(db2, {
			subject: 's1',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		// The OIDC-minted super really is an admin: it can open registration.
		updateInstanceSettings(db2, oidcRoot, { registrationEnabled: true });
		expect(registerLocal(db2, { username: 'late', password: PW }).role).toBe('user');
	});
});

describe('linkOidcSubject', () => {
	it('attaches an OIDC identity to a local account', () => {
		const { db, local } = setup();
		const linked = linkOidcSubject(db, local, { subject: 'sub-root', email: 'r@x.y' });
		expect(linked.oidcSubject).toBe('sub-root');
		expect(linked.email).toBe('r@x.y'); // filled because it was blank
	});

	it('never overwrites an existing email; the account keeps its identity', () => {
		const { db, local } = setup();
		const withEmail = db
			.update(principals)
			.set({ email: 'kept@x.y' })
			.where(eq(principals.id, local.id))
			.returning()
			.get()!;
		const linked = linkOidcSubject(db, withEmail, { subject: 'sub-new', email: 'other@x.y' });
		expect(linked.email).toBe('kept@x.y');
	});

	it('conflicts when the subject already belongs to another account', () => {
		const { db, local } = setup();
		ensureHumanFromOidc(db, { subject: 'claimed', email: 'a@b.c', displayName: 'Alice' });
		expect(() => linkOidcSubject(db, local, { subject: 'claimed', email: '' })).toThrow(
			ConflictError
		);
	});

	it('is a no-op for the same subject, an error for a different one', () => {
		const { db, local } = setup();
		const linked = linkOidcSubject(db, local, { subject: 'sub-root', email: '' });
		expect(linkOidcSubject(db, linked, { subject: 'sub-root', email: '' }).id).toBe(local.id);
		expect(() => linkOidcSubject(db, linked, { subject: 'sub-other', email: '' })).toThrow(
			'already linked'
		);
	});

	it('rejects agents', () => {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'Bot' });
		expect(() => linkOidcSubject(db, agent, { subject: 's', email: '' })).toThrow(ValidationError);
	});
});

describe('unlinkOidcSubject', () => {
	it('refuses when OIDC is the only sign-in method', () => {
		const { db } = setup();
		const alice = ensureHumanFromOidc(db, {
			subject: 'sub-a',
			email: 'a@b.c',
			displayName: 'Alice'
		});
		expect(() => unlinkOidcSubject(db, alice)).toThrow('only sign-in method');
	});

	it('unlinks when local credentials remain', () => {
		const { db, local } = setup();
		const linked = linkOidcSubject(db, local, { subject: 'sub-root', email: '' });
		expect(unlinkOidcSubject(db, linked).oidcSubject).toBeNull();
	});

	it('errors when nothing is linked', () => {
		const { db, local } = setup();
		expect(() => unlinkOidcSubject(db, local)).toThrow('no OIDC identity');
	});

	it('unlinks when a external sign-in remains', () => {
		const db = testDb();
		const dev = ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev' });
		db.update(principals).set({ oidcSubject: 'sub-dev' }).where(eq(principals.id, dev.id)).run();
		const linked = getPrincipal(db, dev.id);
		expect(unlinkOidcSubject(db, linked).oidcSubject).toBeNull();
	});
});

describe('ensureHumanFromExternal', () => {
	it('the first human becomes the superadmin; later ones are users', () => {
		const db = testDb();
		const first = ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev' });
		expect(first).toMatchObject({ kind: 'human', role: 'super', externalUserId: 'ext-1' });
		expect(first.email).toBeNull();
		expect(ensureHumanFromExternal(db, { externalId: 'ext-2', displayName: 'Sam' }).role).toBe(
			'user'
		);
	});

	it('does not bootstrap when another method created the first human', () => {
		const { db } = setup();
		expect(ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev' }).role).toBe(
			'user'
		);
	});

	it('finds the same principal again and follows the external name, never the role', () => {
		const db = testDb();
		const first = ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev' });
		const again = ensureHumanFromExternal(db, {
			externalId: 'ext-1',
			displayName: '  Dev Renamed '
		});
		expect(again.id).toBe(first.id);
		expect(again.displayName).toBe('Dev Renamed');
		expect(again.role).toBe('super');
		expect(listPrincipals(db).filter((p) => p.externalUserId === 'ext-1')).toHaveLength(1);
	});

	it('falls back to the account id for a blank name and refuses a blank id', () => {
		const db = testDb();
		expect(ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: ' ' }).displayName).toBe(
			'ext-1'
		);
		expect(() => ensureHumanFromExternal(db, { externalId: '', displayName: 'X' })).toThrow(
			ValidationError
		);
	});

	it('keeps external ids apart from OIDC subjects', () => {
		const db = testDb();
		const viaOidc = ensureHumanFromOidc(db, { subject: 'ext-1', email: '', displayName: 'O' });
		const viaExternal = ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'M' });
		expect(viaExternal.id).not.toBe(viaOidc.id);
	});
});

describe('agent deactivation', () => {
	function withAgent() {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'claude' });
		return { db, local, agent };
	}

	it('refuses a deactivated agent’s token, and takes it back on reactivation', () => {
		const { db, local, agent } = withAgent();
		const { raw } = issueToken(db, local, { principalId: agent.id, name: 'laptop' });
		expect(verifyToken(db, raw)?.id).toBe(agent.id);

		disableAgent(db, local, agent.id);
		// Tokens are the only way an agent acts, so this is what makes
		// deactivation mean anything. The token itself is left intact.
		expect(verifyToken(db, raw)).toBeNull();

		enableAgent(db, local, agent.id);
		expect(verifyToken(db, raw)?.id).toBe(agent.id);
	});

	it('drops the agent off every card, and does not put it back on reactivation', () => {
		const { db, local, agent } = withAgent();
		const one = createCard(db, local, { title: 'one' });
		const two = createCard(db, local, { title: 'two' });
		assignCard(db, local, one.id, agent.id);
		assignCard(db, local, two.id, agent.id);
		expect(listAssignees(db, local, one.id)).toContain(agent.id);

		disableAgent(db, local, agent.id);
		expect(listAssignees(db, local, one.id)).not.toContain(agent.id);
		expect(listAssignees(db, local, two.id)).not.toContain(agent.id);

		enableAgent(db, local, agent.id);
		expect(listAssignees(db, local, one.id)).not.toContain(agent.id);
	});

	it('records an unassignment per card so each card’s history explains it', () => {
		const { db, local, agent } = withAgent();
		const card = createCard(db, local, { title: 'one' });
		assignCard(db, local, card.id, agent.id);
		disableAgent(db, local, agent.id);

		const types = recentFeed(db, local, 50).map((i) => i.entry.type);
		expect(types).toContain('agent.disabled');
		// Two: the assignment, then the deactivation removing it.
		expect(types.filter((t) => t === 'card.unassigned')).toHaveLength(1);
	});

	it('cannot be assigned while deactivated', () => {
		const { db, local, agent } = withAgent();
		const card = createCard(db, local, { title: 'one' });
		disableAgent(db, local, agent.id);
		expect(() => assignCard(db, local, card.id, agent.id)).toThrow(ValidationError);
	});

	it('stays in the directory, flagged, so its past work keeps its name', () => {
		const { db, local, agent } = withAgent();
		disableAgent(db, local, agent.id);
		// Still listed (comments and activity it authored have to render a name),
		// and the flag is what assignee pickers filter on.
		expect(listPrincipals(db).map((p) => p.id)).toContain(agent.id);
		expect(principalView(getPrincipal(db, agent.id)).disabled).toBe(true);
	});

	it('refuses an agent outside the household, and refuses humans outright', () => {
		const { db, local, agent } = withAgent();
		const outsider = ensureHumanFromOidc(db, {
			subject: 'out',
			email: 'o@b.c',
			displayName: 'Outsider'
		});
		expect(() => disableAgent(db, outsider, agent.id)).toThrow(ForbiddenError);
		expect(() => disableAgent(db, local, local.id)).toThrow(ValidationError);
	});

	it('is idempotent', () => {
		const { db, local, agent } = withAgent();
		const first = disableAgent(db, local, agent.id);
		const second = disableAgent(db, local, agent.id);
		expect(second.disabledAt?.getTime()).toBe(first.disabledAt?.getTime());
		// No second event for a no-op.
		const disables = recentFeed(db, local, 50).filter((i) => i.entry.type === 'agent.disabled');
		expect(disables).toHaveLength(1);
	});
});

describe('agent pictures', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'hb-avatars-'));
		process.env.ATTACHMENTS_DIR = root;
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
		delete process.env.ATTACHMENTS_DIR;
	});

	const png = (tail: number) =>
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tail]);
	const webp = new Uint8Array([
		0x52, 0x49, 0x46, 0x46, 0, 0, 0, 0, 0x57, 0x45, 0x42, 0x50, 0x56, 0x50
	]);
	const files = () => (existsSync(join(root, 'avatars')) ? readdirSync(join(root, 'avatars')) : []);

	it('stores a sniffed image and exposes it through the directory view', () => {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'claude' });
		expect(principalView(agent).avatarUrl).toBeNull();

		const updated = setAgentAvatar(db, local, agent.id, png(1));
		expect(updated.avatarType).toBe('image/png');
		expect(principalView(updated).avatarUrl).toMatch(
			new RegExp(`^/avatars/${agent.id}\\?v=[0-9a-f]{16}$`)
		);
		expect(getAvatar(db, agent.id)).toEqual({ sha256: updated.avatarSha256, type: 'image/png' });
		expect(files()).toEqual([`${agent.id}-${updated.avatarSha256}`]);

		expect(setAgentAvatar(db, local, agent.id, webp).avatarType).toBe('image/webp');
	});

	it('replacing a picture removes the old file, and removing it leaves none', () => {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'claude' });
		setAgentAvatar(db, local, agent.id, png(1));
		const second = setAgentAvatar(db, local, agent.id, png(2));
		expect(files()).toEqual([`${agent.id}-${second.avatarSha256}`]);
		// The same bytes again keep their file rather than deleting it.
		setAgentAvatar(db, local, agent.id, png(2));
		expect(files()).toHaveLength(1);

		const cleared = removeAgentAvatar(db, local, agent.id);
		expect(cleared.avatarSha256).toBeNull();
		expect(cleared.avatarType).toBeNull();
		expect(files()).toEqual([]);
		expect(getAvatar(db, agent.id)).toBeNull();
		// Idempotent.
		expect(removeAgentAvatar(db, local, agent.id).avatarSha256).toBeNull();
	});

	it('refuses anything that is not a small PNG, JPEG, WebP or GIF', () => {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'claude' });
		const svg = new TextEncoder().encode('<svg xmlns="http://www.w3.org/2000/svg"/>');
		expect(() => setAgentAvatar(db, local, agent.id, svg)).toThrow(ValidationError);
		expect(() => setAgentAvatar(db, local, agent.id, new Uint8Array())).toThrow(ValidationError);
		const huge = new Uint8Array(512 * 1024 + 1);
		huge.set(png(0));
		expect(() => setAgentAvatar(db, local, agent.id, huge)).toThrow(ValidationError);
		expect(files()).toEqual([]);
	});

	it("is the owner household's to change, and only for agents", () => {
		const { db, local } = setup();
		const agent = createAgent(db, local, { displayName: 'claude' });
		updateInstanceSettings(db, local, { registrationEnabled: true });
		const other = registerLocal(db, { username: 'other', password: PW });

		expect(() => setAgentAvatar(db, other, agent.id, png(1))).toThrow(ForbiddenError);
		expect(() => removeAgentAvatar(db, other, agent.id)).toThrow(ForbiddenError);
		expect(() => setAgentAvatar(db, local, local.id, png(1))).toThrow(ValidationError);
		expect(() => setAgentAvatar(db, local, crypto.randomUUID(), png(1))).toThrow(NotFoundError);
		// The agent itself acts for its owner, so it may set its own picture.
		expect(setAgentAvatar(db, agent, agent.id, png(1)).avatarType).toBe('image/png');
		expect(files()).toHaveLength(1);
	});
});

describe('profile from the sign-in add-on', () => {
	let root: string;
	beforeEach(() => {
		root = mkdtempSync(join(tmpdir(), 'hb-avatars-'));
		process.env.ATTACHMENTS_DIR = root;
	});
	afterEach(() => {
		rmSync(root, { recursive: true, force: true });
		delete process.env.ATTACHMENTS_DIR;
	});

	const png = (tail: number) =>
		new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, tail]);
	const gif = new Uint8Array([0x47, 0x49, 0x46, 0x38, 0x39, 0x61, 1, 0]);
	const files = () => (existsSync(join(root, 'avatars')) ? readdirSync(join(root, 'avatars')) : []);
	const signIn = (db: ReturnType<typeof testDb>, extra: Record<string, unknown> = {}) =>
		ensureHumanFromExternal(db, { externalId: 'ext-1', displayName: 'Dev', ...extra });

	it('copies the username and picture on first sign-in, and follows them after', () => {
		const db = testDb();
		const first = signIn(db, { username: 'dev', picture: png(1) });
		expect(first.externalUsername).toBe('dev');
		expect(first.avatarType).toBe('image/png');
		expect(principalView(first).avatarUrl).toMatch(/^\/avatars\//);

		const changed = signIn(db, { username: 'dev2', picture: gif });
		expect(changed.id).toBe(first.id);
		expect(changed.externalUsername).toBe('dev2');
		expect(changed.avatarType).toBe('image/gif');
		expect(files()).toEqual([`${first.id}-${changed.avatarSha256}`]);
	});

	it('leaves what it has when the service shares nothing, and clears on an explicit none', () => {
		const db = testDb();
		const first = signIn(db, { username: 'dev', picture: png(1) });
		const quiet = signIn(db);
		expect(quiet.externalUsername).toBe('dev');
		expect(quiet.avatarSha256).toBe(first.avatarSha256);

		const cleared = signIn(db, { username: null, picture: null });
		expect(cleared.externalUsername).toBeNull();
		expect(cleared.avatarSha256).toBeNull();
		expect(files()).toEqual([]);
	});

	it('never fails a sign-in over a picture it cannot draw', () => {
		const db = testDb();
		const first = signIn(db, { picture: png(1) });
		const svg = new TextEncoder().encode('<svg/>');
		const after = signIn(db, { picture: svg });
		expect(after.avatarSha256).toBe(first.avatarSha256);
		const fresh = ensureHumanFromExternal(db, {
			externalId: 'ext-2',
			displayName: 'New',
			picture: new Uint8Array(512 * 1024 + 1)
		});
		expect(fresh.avatarSha256).toBeNull();
	});
});
