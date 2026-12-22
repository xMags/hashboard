import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { ForbiddenError, ValidationError } from '../errors';
import { createBoard } from './boards';
import {
	archiveCard,
	assignCard,
	createCard,
	detachCard,
	getCard,
	getCardWithDoc,
	listBoardCards,
	listCardsAssignedTo,
	listLooseCards,
	moveCard,
	unfinishedCards,
	updateCard
} from './cards';
import { createColumn } from './columns';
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
	const board = createBoard(db, alice, { name: 'project' });
	const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
	return { db, alice, bob, board, column };
}

describe('createCard', () => {
	it('creates a loose card with all placement fields null and a card-kind doc', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'loose', content: '# hello' });
		expect(card.boardId).toBeNull();
		expect(card.columnId).toBeNull();
		expect(card.pos).toBeNull();
		const { doc } = getCardWithDoc(db, alice, card.id);
		expect(doc.kind).toBe('card');
		expect(doc.visibility).toBeNull();
		expect(doc.content).toBe('# hello');
	});

	it('places cards at the end of the column in creation order', () => {
		const { db, alice, board, column } = setup();
		const a = createCard(db, alice, { title: 'a', columnId: column.id });
		const b = createCard(db, alice, { title: 'b', columnId: column.id });
		expect(a.boardId).toBe(board.id);
		expect(a.pos! < b.pos!).toBe(true);
		expect(listBoardCards(db, alice, board.id).map((c) => c.title)).toEqual(['a', 'b']);
	});
});

describe('moveCard', () => {
	it('reorders within a column via prev/next neighbors', () => {
		const { db, alice, board, column } = setup();
		const a = createCard(db, alice, { title: 'a', columnId: column.id });
		const b = createCard(db, alice, { title: 'b', columnId: column.id });
		const c = createCard(db, alice, { title: 'c', columnId: column.id });
		moveCard(db, alice, c.id, { columnId: column.id, prevId: a.id, nextId: b.id });
		expect(listBoardCards(db, alice, board.id).map((x) => x.title)).toEqual(['a', 'c', 'b']);
	});

	it('keeps the denormalized board_id in sync on cross-board moves', () => {
		const { db, alice, column } = setup();
		const card = createCard(db, alice, { title: 'mover', columnId: column.id });
		const board2 = createBoard(db, alice, { name: 'other' });
		const column2 = createColumn(db, alice, { boardId: board2.id, name: 'doing' });
		const moved = moveCard(db, alice, card.id, { columnId: column2.id });
		expect(moved.boardId).toBe(board2.id);
		expect(moved.columnId).toBe(column2.id);
	});

	it('rejects neighbors from a different column', () => {
		const { db, alice, board, column } = setup();
		const a = createCard(db, alice, { title: 'a', columnId: column.id });
		const other = createColumn(db, alice, { boardId: board.id, name: 'done' });
		const b = createCard(db, alice, { title: 'b', columnId: other.id });
		expect(() =>
			moveCard(db, alice, a.id, { columnId: other.id, prevId: a.id, nextId: b.id })
		).toThrowError(ValidationError);
	});

	it('rejects neighbors given in the wrong order as a validation error', () => {
		const { db, alice, column } = setup();
		const a = createCard(db, alice, { title: 'a', columnId: column.id });
		const b = createCard(db, alice, { title: 'b', columnId: column.id });
		const c = createCard(db, alice, { title: 'c', columnId: column.id });
		expect(() =>
			moveCard(db, alice, c.id, { columnId: column.id, prevId: b.id, nextId: a.id })
		).toThrowError(ValidationError);
	});
});

describe('detachCard', () => {
	it('turns a placed card into a loose card', () => {
		const { db, alice, column } = setup();
		const card = createCard(db, alice, { title: 'placed', columnId: column.id });
		const loose = detachCard(db, alice, card.id);
		expect(loose.boardId).toBeNull();
		expect(loose.columnId).toBeNull();
		expect(loose.pos).toBeNull();
	});
});

describe('listLooseCards (inbox)', () => {
	it("contains the household's loose cards, not other people's public ones", () => {
		const { db, alice, bob } = setup();
		const mine = createCard(db, alice, { title: 'mine' });
		const theirs = createCard(db, bob, { title: 'theirs', visibility: 'public' });
		const inbox = listLooseCards(db, alice).map((c) => c.id);
		expect(inbox).toContain(mine.id);
		expect(inbox).not.toContain(theirs.id);
		// still reachable directly, just not in the inbox
		expect(getCard(db, alice, theirs.id).id).toBe(theirs.id);
	});
});

describe('gates', () => {
	it('lets only the creator household flip visibility or archive', () => {
		const { db, alice, bob, board, column } = setup();
		const card = createCard(db, alice, {
			title: 'public card',
			columnId: column.id,
			visibility: 'public'
		});
		expect(() => updateCard(db, bob, card.id, { visibility: 'private' })).toThrowError(
			ForbiddenError
		);
		expect(() => archiveCard(db, bob, card.id)).toThrowError(ForbiddenError);
		// public is read-only outside the household, content edits too
		expect(() => updateCard(db, bob, card.id, { title: 'renamed' })).toThrowError(ForbiddenError);
		archiveCard(db, alice, card.id);
		expect(listBoardCards(db, alice, board.id).map((c) => c.id)).not.toContain(card.id);
	});

	it('link-write opens content edits to anyone, never administration', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'wiki card', visibility: 'link-write' });
		expect(updateCard(db, bob, card.id, { title: 'renamed by bob' }).title).toBe('renamed by bob');
		expect(() => updateCard(db, bob, card.id, { visibility: 'private' })).toThrowError(
			ForbiddenError
		);
		expect(() => archiveCard(db, bob, card.id)).toThrowError(ForbiddenError);
	});
});

describe('unfinishedCards', () => {
	it('drops cards in a finished column and keeps loose ones', () => {
		const { db, alice, board, column } = setup();
		const done = createColumn(db, alice, { boardId: board.id, name: 'Done' });
		const columnIds = { open: column.id, finished: done.id, loose: undefined };
		for (const [title, columnId] of Object.entries(columnIds)) {
			assignCard(db, alice, createCard(db, alice, { title, columnId }).id, alice.id);
		}
		const open = unfinishedCards(db, listCardsAssignedTo(db, alice, alice.id));
		expect(open.map((card) => card.title).sort()).toEqual(['loose', 'open']);
	});
});
