import { afterEach, describe, expect, it, vi } from 'vitest';
import { testDb } from './db/testing';
import { homeFeed } from './home-feed';
import { projectSummaries } from './project-summary';
import type { Actor } from './services/access';
import { createBoard, listBoards } from './services/boards';
import { addLabelToCard, createCard } from './services/cards';
import { createColumn } from './services/columns';
import { createDoc, listDocs } from './services/docs';
import { createLabel } from './services/labels';
import { ensureHumanFromOidc } from './services/principals';

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	const summaries = (viewer: Actor = alice) =>
		projectSummaries(db, listBoards(db, viewer), listDocs(db, viewer));
	return { db, alice, summaries };
}

describe('projectSummaries', () => {
	it('shows unfinished checklists with what comes next', () => {
		const { db, alice, summaries } = setup();
		const { id: boardId } = createBoard(db, alice, { name: 'Garden' });
		const add = (title: string, content: string) =>
			createDoc(db, alice, { title, boardId, content });

		add('Garden: search checklist', '**1 of 3 items done.** Next: M1.2 Filters.');
		add('Garden: search plan', '- [ ] a tick box left in the plan');
		add('Garden: old plan (archive)', '- [ ] never finished');
		add('Garden: setup checklist', '- [x] everything');

		const [garden] = summaries();
		expect(garden.checklists).toEqual([
			{
				id: expect.any(String),
				title: 'Search checklist',
				progress: { done: 1, total: 3 },
				next: 'M1.2 Filters'
			}
		]);
		expect(garden.latest).toEqual([]);
		expect(garden.docCount).toBe(4);
	});

	it('counts cards by what their column is called', () => {
		const { db, alice, summaries } = setup();
		const { id: boardId } = createBoard(db, alice, { name: 'Garden' });
		for (const name of ['To do', 'In progress', 'Done', 'Ideas']) {
			const column = createColumn(db, alice, { boardId, name });
			createCard(db, alice, { title: `${name} card`, columnId: column.id });
		}
		expect(summaries()[0]).toMatchObject({ todo: 1, doing: 1, cardCount: 4 });
	});

	it('puts projects with unfinished work first and gives quiet ones their latest items', () => {
		const { db, alice, summaries } = setup();
		const busy = createBoard(db, alice, { name: 'Busy' });
		createDoc(db, alice, { title: 'Busy: list', boardId: busy.id, content: '- [ ] one' });
		const quiet = createBoard(db, alice, { name: 'Quiet' });
		createDoc(db, alice, { title: 'Quiet: notes', boardId: quiet.id });

		const [first, second] = summaries();
		expect(first.boardId).toBe(busy.id);
		expect(second.latest).toEqual([{ type: 'doc', id: expect.any(String), title: 'Notes' }]);
	});

	it('copes with having no boards', () => {
		expect(setup().summaries()).toEqual([]);
	});
});

describe('homeFeed', () => {
	afterEach(() => vi.useRealTimers());

	it('reads past a burst of like events until the rows are filled', () => {
		// Each step a second later: events of one moment have no fixed order.
		vi.useFakeTimers();
		const nextSecond = () => vi.advanceTimersByTime(1000);

		const { db, alice } = setup();
		for (const name of ['One', 'Two', 'Three', 'Four']) createBoard(db, alice, { name });
		const { id: boardId } = createBoard(db, alice, { name: 'Five' });
		nextSecond();
		const column = createColumn(db, alice, { boardId, name: 'To do' });
		const label = createLabel(db, { name: 'Audio', color: 'green' });
		nextSecond();
		const cards = Array.from({ length: 40 }, (_, n) =>
			createCard(db, alice, { title: `Card ${n}`, columnId: column.id })
		);
		nextSecond();
		for (const card of cards) addLabelToCard(db, alice, card.id, label.id);

		// Rows: 40 labels, 40 cards, then one column and five boards.
		const feed = homeFeed(db, alice, 4);
		expect(feed.items).toHaveLength(82);
		expect(feed.hasMore).toBe(true);
		expect(homeFeed(db, alice, 50)).toMatchObject({ hasMore: false });
	});
});
