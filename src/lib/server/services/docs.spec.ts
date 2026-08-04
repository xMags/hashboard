import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { docRevisions } from '../db/schema';
import { testDb } from '../db/testing';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { assignCard, createCard, getCardWithDoc } from './cards';
import { createDoc, deleteDoc, getDoc, listRevisions, saveDoc, setDocVisibility } from './docs';
import { createAgent, ensureHumanFromOidc } from './principals';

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
	return { db, alice, bob };
}

describe('createDoc', () => {
	it('requires a title for standalone docs', () => {
		const { db, alice } = setup();
		expect(() => createDoc(db, alice, { title: '  ' })).toThrowError(ValidationError);
	});
});

describe('saveDoc', () => {
	it('bumps the version and snapshots a revision', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'spec' });
		const saved = saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: '# v1' });
		expect(saved.version).toBe(1);
		const revisions = listRevisions(db, alice, doc.id);
		expect(revisions.map((r) => r.version)).toEqual([1]);
		expect(revisions[0].content).toBe('# v1');
	});

	it('rejects a stale save with the current version, leaving content intact', () => {
		const { db, alice } = setup();
		const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
		const doc = createDoc(db, alice, { title: 'spec' });
		saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: 'first writer' });
		let conflict: ConflictError | null = null;
		try {
			saveDoc(db, agent, { id: doc.id, baseVersion: 0, content: 'second writer' });
		} catch (e) {
			conflict = e as ConflictError;
		}
		expect(conflict).toBeInstanceOf(ConflictError);
		expect(conflict!.currentVersion).toBe(1);
		expect(getDoc(db, alice, doc.id).content).toBe('first writer');
	});

	it('treats a same-content autosave as a no-op', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'spec' });
		saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: 'stable' });
		const again = saveDoc(db, alice, { id: doc.id, baseVersion: 1, content: 'stable' });
		expect(again.version).toBe(1);
		expect(listRevisions(db, alice, doc.id)).toHaveLength(1);
	});

	it('public docs are read-only for outsiders; link-write is the editable share', () => {
		const { db, alice, bob } = setup();
		const readable = createDoc(db, alice, { title: 'wiki', visibility: 'public' });
		expect(() =>
			saveDoc(db, bob, { id: readable.id, baseVersion: 0, content: 'bob was here' })
		).toThrowError(ForbiddenError);
		const writable = createDoc(db, alice, { title: 'pad', visibility: 'link-write' });
		const saved = saveDoc(db, bob, { id: writable.id, baseVersion: 0, content: 'bob was here' });
		expect(saved.updatedBy).toBe(bob.id);
	});
});

describe('revision coalescing', () => {
	it('coalesces same-author saves within the window into one revision', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'spec' });
		saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: 'draft one' });
		const saved = saveDoc(db, alice, { id: doc.id, baseVersion: 1, content: 'draft two' });
		expect(saved.version).toBe(2); // the concurrency token still bumps per save
		const revisions = listRevisions(db, alice, doc.id);
		expect(revisions.map((r) => r.version)).toEqual([2]);
		expect(revisions[0].content).toBe('draft two');
	});

	it('a different author always starts a new revision', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, alice, { title: 'spec', visibility: 'link-write' });
		saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: 'alice wrote' });
		saveDoc(db, bob, { id: doc.id, baseVersion: 1, content: 'bob wrote' });
		expect(listRevisions(db, alice, doc.id).map((r) => r.version)).toEqual([2, 1]);
	});

	it('a save outside the window starts a new revision', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'spec' });
		saveDoc(db, alice, { id: doc.id, baseVersion: 0, content: 'old session' });
		// Age the stored revision past the window (same idiom as sessions.spec).
		db.update(docRevisions)
			.set({ createdAt: new Date(Date.now() - 6 * 60 * 1000) })
			.where(eq(docRevisions.docId, doc.id))
			.run();
		saveDoc(db, alice, { id: doc.id, baseVersion: 1, content: 'new session' });
		expect(listRevisions(db, alice, doc.id).map((r) => r.version)).toEqual([2, 1]);
	});
});

describe('doc visibility', () => {
	it('hides private standalone docs from other households', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, alice, { title: 'diary', visibility: 'private' });
		expect(() => getDoc(db, bob, doc.id)).toThrowError(NotFoundError);
		expect(getDoc(db, alice, doc.id).id).toBe(doc.id);
	});

	it('setDocVisibility flips standalone docs, creator-household only', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, alice, { title: 'notes', visibility: 'public' });
		expect(() => setDocVisibility(db, bob, { id: doc.id, visibility: 'private' })).toThrowError(
			ForbiddenError
		);
		setDocVisibility(db, alice, { id: doc.id, visibility: 'private' });
		expect(() => getDoc(db, bob, doc.id)).toThrowError(NotFoundError);
		const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
		setDocVisibility(db, agent, { id: doc.id, visibility: 'public' }); // household acts as one
		expect(getDoc(db, bob, doc.id).visibility).toBe('public');
	});

	it('setDocVisibility refuses card docs — they inherit the card', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'a card' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		expect(() => setDocVisibility(db, alice, { id: doc.id, visibility: 'private' })).toThrowError(
			ValidationError
		);
	});

	it('resolves card-doc visibility through the owning card', () => {
		const { db, alice, bob } = setup();
		const agent = createAgent(db, bob, { displayName: 'Bob Agent' });
		const card = createCard(db, alice, { title: 'secret', visibility: 'private' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		expect(() => getDoc(db, bob, doc.id)).toThrowError(NotFoundError);
		assignCard(db, alice, card.id, agent.id);
		// bob sees it through his agent's assignment
		expect(getDoc(db, bob, doc.id).id).toBe(doc.id);
	});
});

describe('deleteDoc', () => {
	it('refuses card docs and enforces the creator gate on standalone docs', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'a card' });
		const { doc: cardDoc } = getCardWithDoc(db, alice, card.id);
		expect(() => deleteDoc(db, alice, cardDoc.id)).toThrowError(ValidationError);
		const doc = createDoc(db, alice, { title: 'mine' });
		expect(() => deleteDoc(db, bob, doc.id)).toThrowError(Error);
		deleteDoc(db, alice, doc.id);
		expect(() => getDoc(db, alice, doc.id)).toThrowError(NotFoundError);
	});
});
