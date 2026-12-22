import type { ActivityLine } from '$lib/types';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { testDb } from './db/testing';
import { homeActivity } from './home-feed';
import { projectSummaries } from './project-summary';
import type { Actor } from './services/access';
import { createBoard, listBoards } from './services/boards';
import { addLabelToCard, archiveCard, createCard, moveCard } from './services/cards';
import { createColumn } from './services/columns';
import { createDoc, listDocs, saveDoc } from './services/docs';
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

describe('homeActivity', () => {
	beforeEach(() => vi.useFakeTimers({ now: new Date('2026-01-10T12:00:00Z') }));
	afterEach(() => vi.useRealTimers());

	/** Events of one moment have no fixed order, so each step gets its own. */
	const wait = (minutes = 1) => vi.advanceTimersByTime(minutes * 60 * 1000);

	function setupActivity() {
		const { db, alice } = setup();
		const garden = createBoard(db, alice, { name: 'Garden' });
		const kitchen = createBoard(db, alice, { name: 'Kitchen' });
		const activity = (count = 10) =>
			homeActivity(db, alice, { boards: listBoards(db, alice), count });
		return { db, alice, garden, kitchen, activity };
	}

	const told = (lines: ActivityLine[]) =>
		lines.map(({ text, note }) => (note ? `${text} (${note})` : text));

	it('makes one block of work that switches between two projects', () => {
		const { db, alice, garden, kitchen, activity } = setupActivity();
		wait(120);
		const plan = createDoc(db, alice, { title: 'Garden: plan', boardId: garden.id });
		wait();
		createDoc(db, alice, { title: 'Recipes', boardId: kitchen.id });
		wait();
		const second = saveDoc(db, alice, { id: plan.id, content: 'a', baseVersion: plan.version });
		wait(120);
		saveDoc(db, alice, { id: plan.id, content: 'b', baseVersion: second.version });

		const blocks = activity().blocks.slice(0, 3);
		expect(blocks.map((block) => [block.boardId, told(block.lines)])).toEqual([
			[garden.id, ['Plan (Edited)']],
			[garden.id, ['Plan (New)']],
			[kitchen.id, ['Recipes (New)']]
		]);
	});

	it('counts cards, names a single one and says where they went', () => {
		const { db, alice, garden, activity } = setupActivity();
		wait(120);
		const todo = createColumn(db, alice, { boardId: garden.id, name: 'To do' });
		const done = createColumn(db, alice, { boardId: garden.id, name: 'Done' });
		wait();
		const cards = ['Rake', 'Dig', 'Sow'].map((title) =>
			createCard(db, alice, { title, columnId: todo.id })
		);
		wait();
		for (const card of cards) moveCard(db, alice, card.id, { columnId: done.id });
		wait();
		archiveCard(db, alice, cards[0].id);

		expect(told(activity().blocks[0].lines).slice(0, 3)).toEqual([
			'Rake (Archived)',
			'Moved 3 cards to Done',
			'Added 3 cards'
		]);
	});

	it('files a description edit under its card', () => {
		const { db, alice, garden, activity } = setupActivity();
		const column = createColumn(db, alice, { boardId: garden.id, name: 'To do' });
		const card = createCard(db, alice, { title: 'Rake: leaves', columnId: column.id });
		wait(120);
		saveDoc(db, alice, { id: card.docId, content: 'soon', baseVersion: 0 });

		const [block] = activity().blocks;
		expect(block.boardId).toBe(garden.id);
		expect(block.lines).toMatchObject([{ text: 'Rake: leaves', href: `/cards/${card.id}` }]);
	});

	it('reads past a burst of events until the blocks are filled', () => {
		const { db, alice, garden, activity } = setupActivity();
		wait(120);
		const column = createColumn(db, alice, { boardId: garden.id, name: 'To do' });
		const label = createLabel(db, { name: 'Audio', color: 'green' });
		for (let n = 0; n < 40; n++) {
			const card = createCard(db, alice, { title: `Card ${n}`, columnId: column.id });
			addLabelToCard(db, alice, card.id, label.id);
		}

		const { blocks, hasMore } = activity(1);
		expect(blocks).toHaveLength(1);
		expect(told(blocks[0].lines)).toContain('Labelled 40 cards');
		expect(hasMore).toBe(true);
		expect(activity(50).hasMore).toBe(false);
	});

	it('does not say which board it was when the viewer may not see it', () => {
		const { db, alice, garden } = setupActivity();
		createDoc(db, alice, { title: 'Garden: plan', boardId: garden.id });
		const { blocks } = homeActivity(db, alice, { boards: [], count: 5 });
		expect(blocks.every((block) => block.boardId === null)).toBe(true);
	});
});
