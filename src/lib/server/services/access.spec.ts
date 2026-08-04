import { describe, expect, it } from 'vitest';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import { testDb } from '../db/testing';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { household, isCardListed } from './access';
import { createBoard, getBoard, listBoards, updateBoard } from './boards';
import { archiveCard, assignCard, createCard, getCard, moveCard, updateCard } from './cards';
import { createColumn, renameColumn } from './columns';
import { createDoc, getDoc, saveDoc } from './docs';
import { linkDoc, listCardDocs } from './links';
import { createAgent, ensureHumanFromOidc, getPrincipal } from './principals';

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
	const guest = getPrincipal(db, GUEST_PRINCIPAL_ID);
	return { db, alice, bob, agent, guest };
}

describe('household', () => {
	it('is the same set for a human and their agent, and excludes others', () => {
		const { db, alice, bob, agent } = setup();
		const fromHuman = household(db, alice).sort();
		const fromAgent = household(db, agent).sort();
		expect(fromHuman).toEqual(fromAgent);
		expect(fromHuman).toContain(alice.id);
		expect(fromHuman).toContain(agent.id);
		expect(fromHuman).not.toContain(bob.id);
	});

	it('is empty for Guest — anonymous visitors own nothing', () => {
		const { db, guest } = setup();
		expect(household(db, guest)).toEqual([]);
	});

	it('still bootstraps the first real human to super with Guest seeded', () => {
		const { alice } = setup();
		expect(alice.role).toBe('super');
	});
});

describe('the mode matrix, for a stranger and for Guest', () => {
	it('private: unreadable (NotFound) outside the household', () => {
		const { db, alice, bob, guest } = setup();
		const card = createCard(db, bob, { title: 'secret' }); // private is the default
		expect(() => getCard(db, alice, card.id)).toThrowError(NotFoundError);
		expect(() => getCard(db, guest, card.id)).toThrowError(NotFoundError);
		expect(getCard(db, bob, card.id).id).toBe(card.id);
	});

	it('link-read: world-readable at the URL, not writable, not listed', () => {
		const { db, alice, bob, guest } = setup();
		const card = createCard(db, bob, { title: 'shared spec', visibility: 'link-read' });
		expect(getCard(db, alice, card.id).id).toBe(card.id);
		expect(getCard(db, guest, card.id).id).toBe(card.id);
		expect(() => updateCard(db, alice, card.id, { title: 'renamed' })).toThrowError(ForbiddenError);
		expect(() => updateCard(db, guest, card.id, { title: 'renamed' })).toThrowError(ForbiddenError);
		expect(isCardListed(db, household(db, alice), getCard(db, bob, card.id))).toBe(false);
	});

	it('link-write: world-writable, still not listed', () => {
		const { db, alice, bob, guest } = setup();
		const card = createCard(db, bob, { title: 'wiki card', visibility: 'link-write' });
		expect(updateCard(db, alice, card.id, { title: 'edited by alice' }).title).toBe(
			'edited by alice'
		);
		expect(updateCard(db, guest, card.id, { title: 'edited anonymously' }).title).toBe(
			'edited anonymously'
		);
		expect(isCardListed(db, household(db, alice), getCard(db, bob, card.id))).toBe(false);
	});

	it('public: world-readable and listed, but read-only outside the household', () => {
		const { db, alice, bob, guest } = setup();
		const card = createCard(db, bob, { title: 'announcement', visibility: 'public' });
		expect(getCard(db, alice, card.id).id).toBe(card.id);
		expect(getCard(db, guest, card.id).id).toBe(card.id);
		expect(isCardListed(db, household(db, alice), getCard(db, bob, card.id))).toBe(true);
		expect(() => updateCard(db, alice, card.id, { title: 'defaced' })).toThrowError(ForbiddenError);
	});
});

describe('assignment', () => {
	it('shares a private card with the whole household when the agent is assigned', () => {
		const { db, alice, bob, agent } = setup();
		const card = createCard(db, bob, { title: 'secret' });
		assignCard(db, bob, card.id, agent.id);
		expect(getCard(db, agent, card.id).id).toBe(card.id);
		// household symmetry: the agent's owner sees what the agent is assigned to
		expect(getCard(db, alice, card.id).id).toBe(card.id);
	});

	it('opens a private board to principals assigned to a card on it — read, not write', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'bob private' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, bob, { title: 'for alice', columnId: column.id });
		assignCard(db, bob, card.id, alice.id);
		expect(getBoard(db, alice, board.id).id).toBe(board.id);
		expect(listBoards(db, alice).map((b) => b.id)).toContain(board.id);
		// assignment shares the card, not the board's edit rights
		expect(() => updateBoard(db, alice, board.id, { name: 'taken over' })).toThrowError(
			ForbiddenError
		);
		expect(() => renameColumn(db, alice, column.id, 'mine now')).toThrowError(ForbiddenError);
		// but the assignee can still reposition their card within the board
		const other = createColumn(db, bob, { boardId: board.id, name: 'doing' });
		expect(moveCard(db, alice, card.id, { columnId: other.id }).columnId).toBe(other.id);
	});
});

describe('cascade: container grants flow downward', () => {
	it('a private card on a public board is readable and listed through the board', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'open board', visibility: 'public' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, bob, { title: 'default private', columnId: column.id });
		expect(getCard(db, alice, card.id).id).toBe(card.id);
		expect(isCardListed(db, household(db, alice), getCard(db, bob, card.id))).toBe(true);
		// read cascades; write does not (public is read-only)
		expect(() => updateCard(db, alice, card.id, { title: 'nope' })).toThrowError(ForbiddenError);
	});

	it('a link-write board makes its private cards and their description docs writable', () => {
		const { db, bob, guest } = setup();
		const board = createBoard(db, bob, { name: 'shared board', visibility: 'link-write' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, bob, { title: 'task', columnId: column.id, content: 'body' });
		expect(getCard(db, guest, card.id).id).toBe(card.id);
		expect(updateCard(db, guest, card.id, { title: 'anon edit' }).title).toBe('anon edit');
		const doc = getDoc(db, guest, getCard(db, guest, card.id).docId);
		const saved = saveDoc(db, guest, {
			id: doc.id,
			baseVersion: doc.version,
			content: 'anonymous words'
		});
		expect(saved.content).toBe('anonymous words');
	});

	it('a shared card carries its linked docs with it, at the shared level', () => {
		const { db, alice, bob, guest } = setup();
		const card = createCard(db, bob, { title: 'spec card', visibility: 'link-write' });
		const doc = createDoc(db, bob, { title: 'attached spec' }); // private on its own
		linkDoc(db, bob, { cardId: card.id, docId: doc.id });
		// readable and writable through the card, for stranger and Guest alike
		expect(getDoc(db, alice, doc.id).id).toBe(doc.id);
		expect(listCardDocs(db, guest, card.id).map((d) => d.id)).toContain(doc.id);
		const fresh = getDoc(db, guest, doc.id);
		expect(
			saveDoc(db, guest, { id: doc.id, baseVersion: fresh.version, content: 'via card' }).content
		).toBe('via card');
	});

	it('cascade never flows upward: a shared card does not open its private board', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'bob private' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, bob, {
			title: 'shared out',
			columnId: column.id,
			visibility: 'link-read'
		});
		expect(getCard(db, alice, card.id).id).toBe(card.id);
		expect(() => getBoard(db, alice, board.id)).toThrowError(NotFoundError);
	});
});

describe('escalation regressions (each pins a red-team finding)', () => {
	it('linking cannot escalate doc read into doc write', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, bob, { title: 'reference', visibility: 'public' }); // world-readable, read-only
		const mine = createCard(db, alice, { title: 'my card', visibility: 'link-write' });
		expect(() => linkDoc(db, alice, { cardId: mine.id, docId: doc.id })).toThrowError(
			ForbiddenError
		);
	});

	it('a link-write stranger cannot self-assign durable access', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, bob, { title: 'wiki card', visibility: 'link-write' });
		expect(() => assignCard(db, alice, card.id, alice.id)).toThrowError(ForbiddenError);
	});

	it('Guest cannot create loose cards, and its board cards are forced private', () => {
		const { db, bob, guest } = setup();
		expect(() => createCard(db, guest, { title: 'anon loose' })).toThrowError(ForbiddenError);
		const board = createBoard(db, bob, { name: 'open', visibility: 'link-write' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, guest, {
			title: 'anon card',
			columnId: column.id,
			visibility: 'public'
		});
		expect(card.visibility).toBe('private');
	});

	it('Guest can be neither assigned nor an assigner', () => {
		const { db, bob, guest } = setup();
		const board = createBoard(db, bob, { name: 'open', visibility: 'link-write' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, bob, { title: 'task', columnId: column.id });
		expect(() => assignCard(db, bob, card.id, GUEST_PRINCIPAL_ID)).toThrowError(ValidationError);
		expect(() => assignCard(db, guest, card.id, bob.id)).toThrowError(ForbiddenError);
	});

	it("Guest-created cards fall to the board household's administration", () => {
		const { db, bob, guest } = setup();
		const board = createBoard(db, bob, { name: 'open', visibility: 'link-write' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const card = createCard(db, guest, { title: 'anon card', columnId: column.id });
		// no anonymous visitor may administer it…
		expect(() => archiveCard(db, guest, card.id)).toThrowError(ForbiddenError);
		// …but the board's owner can, else anonymous content would be immortal
		expect(archiveCard(db, bob, card.id).archivedAt).not.toBeNull();
	});
});
