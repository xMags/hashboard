import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { createCard } from './cards';
import { addComment, deleteComment, listCardComments, listDocComments } from './comments';
import { createDoc } from './docs';
import { ensureHumanFromOidc } from './principals';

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

describe('addComment', () => {
	it('comments on cards and docs, but never both or neither', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'discuss' });
		const doc = createDoc(db, alice, { title: 'spec' });
		addComment(db, alice, { cardId: card.id, body: 'on the card' });
		addComment(db, alice, { docId: doc.id, body: 'on the doc' });
		expect(listCardComments(db, alice, card.id).map((c) => c.body)).toEqual(['on the card']);
		expect(listDocComments(db, alice, doc.id).map((c) => c.body)).toEqual(['on the doc']);
		expect(() => addComment(db, alice, { body: 'floating' })).toThrowError(ValidationError);
		expect(() =>
			addComment(db, alice, { cardId: card.id, docId: doc.id, body: 'both' })
		).toThrowError(ValidationError);
	});

	it('commenting is a write: read-only viewers cannot post', () => {
		const { db, alice, bob } = setup();
		const readable = createCard(db, alice, { title: 'announcement', visibility: 'public' });
		expect(() => addComment(db, bob, { cardId: readable.id, body: 'drive-by' })).toThrowError(
			ForbiddenError
		);
		const writable = createCard(db, alice, { title: 'wiki card', visibility: 'link-write' });
		expect(addComment(db, bob, { cardId: writable.id, body: 'contribution' }).body).toBe(
			'contribution'
		);
	});

	it('requires seeing the subject', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'secret', visibility: 'private' });
		expect(() => addComment(db, bob, { cardId: card.id, body: 'psst' })).toThrowError(
			NotFoundError
		);
	});
});

describe('deleteComment', () => {
	it("is author-household or the subject's administrator", () => {
		const { db, alice, bob } = setup();
		const carol = ensureHumanFromOidc(db, {
			subject: 'carol',
			email: 'carol@example.com',
			displayName: 'Carol'
		});
		const card = createCard(db, alice, { title: 'discuss', visibility: 'link-write' });
		// a third party may neither delete bob's comment…
		const first = addComment(db, bob, { cardId: card.id, body: 'mine' });
		expect(() => deleteComment(db, carol, first.id)).toThrowError(ForbiddenError);
		// …but the author still can…
		deleteComment(db, bob, first.id);
		// …and so can the card's creator (moderation — also the only way Guest
		// comments ever get removed, since Guest's household is empty).
		const second = addComment(db, bob, { cardId: card.id, body: 'spam' });
		deleteComment(db, alice, second.id);
		expect(listCardComments(db, alice, card.id)).toHaveLength(0);
	});
});
