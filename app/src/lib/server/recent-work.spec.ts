import { describe, expect, it } from 'vitest';
import { testDb } from './db/testing';
import { recentWork } from './recent-work';
import { createBoard } from './services/boards';
import { createCard, getCardWithDoc } from './services/cards';
import { createColumn } from './services/columns';
import { createDoc, saveDoc } from './services/docs';
import { createAgent, ensureHumanFromOidc } from './services/principals';

const LONG_AGO = new Date(0);

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	const agent = createAgent(db, alice, { displayName: 'Helper' });
	const board = createBoard(db, alice, { name: 'Garden' });
	const addColumn = (name: string) => createColumn(db, alice, { boardId: board.id, name }).id;
	return { db, alice, agent, board, addColumn };
}

describe('recentWork', () => {
	it('counts each card and document once, per board', () => {
		const { db, alice, agent, board, addColumn } = setup();
		const columnId = addColumn('To do');
		const card = createCard(db, agent, { title: 'Water', columnId });
		const { doc: description } = getCardWithDoc(db, agent, card.id);
		saveDoc(db, agent, {
			id: card.docId,
			baseVersion: description.version,
			content: 'Every day'
		});
		const doc = createDoc(db, agent, { title: 'Plan', boardId: board.id });
		saveDoc(db, agent, { id: doc.id, baseVersion: doc.version, content: 'Dig' });
		createDoc(db, agent, { title: 'Loose note' });
		createCard(db, alice, { title: 'Not the agent', columnId });

		const work = recentWork(db, agent.id, LONG_AGO);
		expect(work).toHaveLength(2);
		expect(work).toContainEqual(expect.objectContaining({ boardId: board.id, cards: 1, docs: 1 }));
		expect(work).toContainEqual(expect.objectContaining({ boardId: null, cards: 0, docs: 1 }));
	});

	it('leaves out anything before the date', () => {
		const { db, agent } = setup();
		createDoc(db, agent, { title: 'Old' });
		expect(recentWork(db, agent.id, new Date(Date.now() + 60_000))).toEqual([]);
	});
});
