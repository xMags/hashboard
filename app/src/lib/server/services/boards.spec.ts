import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { ForbiddenError, NotFoundError } from '../errors';
import { boardFeed } from './activity';
import { archiveBoard, createBoard, listArchivedBoards, listBoards, updateBoard } from './boards';
import {
	archiveColumn,
	createColumn,
	listArchivedColumns,
	listColumns,
	moveColumn,
	unarchiveColumn
} from './columns';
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

describe('columns', () => {
	it('appends in order and reorders via moveColumn', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'project' });
		const todo = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		const doing = createColumn(db, alice, { boardId: board.id, name: 'doing' });
		const done = createColumn(db, alice, { boardId: board.id, name: 'done' });
		expect(listColumns(db, alice, board.id).map((c) => c.name)).toEqual(['todo', 'doing', 'done']);
		moveColumn(db, alice, done.id, { prevId: todo.id, nextId: doing.id });
		expect(listColumns(db, alice, board.id).map((c) => c.name)).toEqual(['todo', 'done', 'doing']);
	});

	it('refuses columns on boards the actor cannot see', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, alice, { name: 'private', visibility: 'private' });
		expect(() => createColumn(db, bob, { boardId: board.id, name: 'nope' })).toThrowError(
			NotFoundError
		);
	});

	it('archives and restores a column, board-creator-only', () => {
		const { db, alice, bob } = setup();
		// public so bob can even see it; the point is the Forbidden, not a 404
		const board = createBoard(db, alice, { name: 'project', visibility: 'public' });
		const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		archiveColumn(db, alice, column.id);
		expect(listColumns(db, alice, board.id)).toHaveLength(0);
		expect(listArchivedColumns(db, alice, board.id).map((c) => c.id)).toEqual([column.id]);
		expect(() => unarchiveColumn(db, bob, column.id)).toThrowError(ForbiddenError);
		unarchiveColumn(db, alice, column.id);
		expect(listColumns(db, alice, board.id).map((c) => c.id)).toEqual([column.id]);
		expect(listArchivedColumns(db, alice, board.id)).toHaveLength(0);
	});
});

describe('board gates and listing', () => {
	it('public boards are read-only for other households', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, alice, { name: 'shared', visibility: 'public' });
		expect(listBoards(db, bob).map((b) => b.id)).toContain(board.id);
		expect(() => updateBoard(db, bob, board.id, { name: 'renamed by bob' })).toThrowError(
			ForbiddenError
		);
		expect(() => updateBoard(db, bob, board.id, { visibility: 'private' })).toThrowError(
			ForbiddenError
		);
		expect(() => archiveBoard(db, bob, board.id)).toThrowError(ForbiddenError);
	});

	it('link-write boards are editable by any reader, but never administrable', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, alice, { name: 'wiki', visibility: 'link-write' });
		expect(updateBoard(db, bob, board.id, { name: 'renamed by bob' }).name).toBe('renamed by bob');
		expect(() => updateBoard(db, bob, board.id, { visibility: 'private' })).toThrowError(
			ForbiddenError
		);
		expect(() => archiveBoard(db, bob, board.id)).toThrowError(ForbiddenError);
	});

	it('excludes archived boards from listBoards and surfaces them in the archive', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, alice, { name: 'done with this' });
		archiveBoard(db, alice, board.id);
		expect(listBoards(db, alice).map((b) => b.id)).not.toContain(board.id);
		expect(listArchivedBoards(db, alice).map((b) => b.id)).toContain(board.id);
		// Visibility still applies in the archive.
		const secret = createBoard(db, alice, { name: 'secret', visibility: 'private' });
		archiveBoard(db, alice, secret.id);
		expect(listArchivedBoards(db, bob).map((b) => b.id)).not.toContain(secret.id);
	});

	it('stores the icon and colour, and null puts them back to automatic', () => {
		const { db, alice } = setup();
		const plain = createBoard(db, alice, { name: 'plain' });
		expect(plain).toMatchObject({ icon: null, color: null });

		const board = createBoard(db, alice, { name: 'player', icon: 'play', color: 'orange' });
		expect(board).toMatchObject({ icon: 'play', color: 'orange' });

		const recolored = updateBoard(db, alice, board.id, { color: 'green' });
		expect(recolored).toMatchObject({ icon: 'play', color: 'green' });

		const cleared = updateBoard(db, alice, board.id, { icon: null, color: null });
		expect(cleared).toMatchObject({ icon: null, color: null });
	});

	it('records activity for board mutations', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'audited' });
		updateBoard(db, alice, board.id, { name: 'renamed' });
		const types = boardFeed(db, board.id).map((e) => e.type);
		expect(types).toContain('board.created');
		expect(types).toContain('board.updated');
	});
});
