import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { NotFoundError, ValidationError } from '../errors';
import { cardFeed, docFeed } from './activity';
import { createBoard } from './boards';
import { archiveCard, createCard, getCardWithDoc } from './cards';
import { createColumn } from './columns';
import { createDoc, deleteDoc } from './docs';
import { enrichFeed, recentFeed } from './feed';
import { linkDoc, listCardDocs, listDocCards, unlinkDoc } from './links';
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

describe('linkDoc', () => {
	it('links and reads back from both directions', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(listCardDocs(db, alice, card.id).map((d) => d.id)).toEqual([doc.id]);
		expect(listDocCards(db, alice, doc.id).map((c) => c.id)).toEqual([card.id]);
	});

	it('is idempotent: one row, one event', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(listCardDocs(db, alice, card.id)).toHaveLength(1);
		expect(cardFeed(db, card.id).filter((e) => e.type === 'card.doc_linked')).toHaveLength(1);
	});

	it('refuses card descriptions — ownership is not reference', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const other = createCard(db, alice, { title: 'other' });
		const { doc } = getCardWithDoc(db, alice, other.id);
		expect(() => linkDoc(db, alice, { cardId: card.id, docId: doc.id })).toThrowError(
			ValidationError
		);
	});

	it('requires seeing both endpoints (NotFound hides either)', () => {
		const { db, alice, bob } = setup();
		const aliceCard = createCard(db, alice, { title: 'mine' });
		const bobPrivateDoc = createDoc(db, bob, { title: 'secret', visibility: 'private' });
		expect(() =>
			linkDoc(db, alice, { cardId: aliceCard.id, docId: bobPrivateDoc.id })
		).toThrowError(NotFoundError);

		const bobPrivateCard = createCard(db, bob, { title: 'hidden', visibility: 'private' });
		const publicDoc = createDoc(db, alice, { title: 'open' });
		expect(() =>
			linkDoc(db, alice, { cardId: bobPrivateCard.id, docId: publicDoc.id })
		).toThrowError(NotFoundError);
	});

	it('a household agent links what its owner can', () => {
		const { db, alice } = setup();
		const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
		const card = createCard(db, alice, { title: 'card', visibility: 'private' });
		const doc = createDoc(db, alice, { title: 'spec', visibility: 'private' });
		linkDoc(db, agent, { cardId: card.id, docId: doc.id });
		expect(listCardDocs(db, alice, card.id)).toHaveLength(1);
	});
});

describe('link visibility asymmetries', () => {
	it('linked docs ride along with their card — the cascade IS the share', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'public card', visibility: 'public' });
		const doc = createDoc(db, alice, { title: 'diary' }); // private on its own
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(listCardDocs(db, alice, card.id)).toHaveLength(1);
		// bob reads the card, so he reads what it carries
		expect(listCardDocs(db, bob, card.id).map((d) => d.id)).toEqual([doc.id]);
	});

	it('backlinks never disclose cards the viewer cannot discover', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'hidden', visibility: 'private' });
		const linked = createCard(db, alice, { title: 'shared by link', visibility: 'link-read' });
		const doc = createDoc(db, alice, { title: 'open', visibility: 'public' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		linkDoc(db, alice, { cardId: linked.id, docId: doc.id });
		expect(listDocCards(db, alice, doc.id)).toHaveLength(2);
		// cascade flows card→doc, never doc→card: neither the private card nor
		// the link-read one (its id IS its capability) may surface for bob
		expect(listDocCards(db, bob, doc.id)).toHaveLength(0);
	});

	it('drops archived cards from backlinks', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'done' });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		archiveCard(db, alice, card.id);
		expect(listDocCards(db, alice, doc.id)).toHaveLength(0);
	});
});

describe('unlinkDoc', () => {
	it('removes the link; a second unlink is a silent no-op', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		unlinkDoc(db, alice, { cardId: card.id, docId: doc.id });
		unlinkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(listCardDocs(db, alice, card.id)).toHaveLength(0);
		expect(cardFeed(db, card.id).filter((e) => e.type === 'card.doc_unlinked')).toHaveLength(1);
	});
});

describe('links and the activity log', () => {
	it('one event row serves both feeds, with the board attached', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'b' });
		const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		const card = createCard(db, alice, { title: 'card', columnId: column.id });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		const fromCard = cardFeed(db, card.id).find((e) => e.type === 'card.doc_linked');
		const fromDoc = docFeed(db, doc.id).find((e) => e.type === 'card.doc_linked');
		expect(fromCard?.id).toBe(fromDoc?.id);
		expect(fromCard?.boardId).toBe(board.id);
	});

	it('deleteDoc cascades the link away but the event outlives it', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const doc = createDoc(db, alice, { title: 'spec' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		deleteDoc(db, alice, doc.id);
		expect(listCardDocs(db, alice, card.id)).toHaveLength(0);
		const event = cardFeed(db, card.id).find((e) => e.type === 'card.doc_linked');
		expect(event).toBeDefined();
		expect(event!.docId).toBeNull(); // FK SET NULL
		expect((event!.data as { docId: string }).docId).toBe(doc.id); // story intact
	});

	it("enrichFeed drops a link event when the viewer can't see both ends", () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'private card', visibility: 'private' });
		const doc = createDoc(db, alice, { title: 'public doc' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		// bob may open the doc's page; the private card must not surface there.
		const rows = docFeed(db, doc.id);
		expect(enrichFeed(db, bob, rows).some((i) => i.entry.type === 'card.doc_linked')).toBe(false);
		expect(enrichFeed(db, alice, rows).some((i) => i.entry.type === 'card.doc_linked')).toBe(true);
	});

	it('recentFeed hides link events naming an invisible endpoint', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'private card', visibility: 'private' });
		const doc = createDoc(db, alice, { title: 'public doc' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(recentFeed(db, bob).some((i) => i.entry.type === 'card.doc_linked')).toBe(false);
		expect(recentFeed(db, alice).some((i) => i.entry.type === 'card.doc_linked')).toBe(true);
	});
});
