import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { archiveBoard, createBoard } from './boards';
import { archiveCard, assignCard, createCard } from './cards';
import { createColumn } from './columns';
import { createDoc } from './docs';
import { ensureHumanFromOidc } from './principals';
import { search } from './search';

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

describe('search', () => {
	it('ignores queries shorter than two characters rather than returning everything', () => {
		const { db, alice } = setup();
		createCard(db, alice, { title: 'a card' });
		expect(search(db, alice, 'a').total).toBe(0);
		expect(search(db, alice, '  ').total).toBe(0);
	});

	it('matches boards, cards and documents by title', () => {
		const { db, alice } = setup();
		createBoard(db, alice, { name: 'rendition work' });
		createCard(db, alice, { title: 'rendition contract' });
		createDoc(db, alice, { title: 'rendition notes' });
		const results = search(db, alice, 'rendition');
		expect(results.boards).toHaveLength(1);
		expect(results.cards).toHaveLength(1);
		expect(results.docs).toHaveLength(1);
		expect(results.total).toBe(3);
	});

	it('finds a card by its description body, not just its title', () => {
		const { db, alice } = setup();
		createCard(db, alice, {
			title: 'unrelated title',
			content: 'the endpoint speaks stateless streamable HTTP'
		});
		const results = search(db, alice, 'streamable');
		expect(results.cards).toHaveLength(1);
		expect(results.cards[0].title).toBe('unrelated title');
		expect(results.cards[0].snippet).toContain('streamable');
	});

	it('strips markdown out of the snippet and cuts on word boundaries', () => {
		const { db, alice } = setup();
		createCard(db, alice, {
			title: 'unrelated title',
			content: [
				'## What is done',
				'',
				'- [x] Bearer auth resolved by the hooks gate, before the route runs',
				'- [ ] Read tools return the same `streamable` renditions everywhere',
				'',
				'| Group | Tools |',
				'| --- | --- |',
				'| Docs | 8 |'
			].join('\n')
		});
		const [hit] = search(db, alice, 'streamable').cards;
		expect(hit.snippet).toContain('streamable');
		// None of the structure that made the old snippet unreadable.
		expect(hit.snippet).not.toContain('- [');
		expect(hit.snippet).not.toContain('`');
		expect(hit.snippet).not.toContain('|');
		expect(hit.snippet).not.toContain('##');
		// The ends are whole words, not the halves a fixed-offset slice leaves
		// behind. Both edges must appear as words in the source, not merely as
		// substrings of one.
		const words = hit.snippet!.replace(/…/g, ' ').trim().split(/\s+/);
		const source = new Set(
			'What is done Bearer auth resolved by the hooks gate before route runs Read tools return same streamable renditions everywhere Group Tools Docs 8'.split(
				' '
			)
		);
		expect(source).toContain(words[0].replace(/[.,]$/, ''));
		expect(source).toContain(words[words.length - 1].replace(/[.,]$/, ''));
	});

	it('never surfaces a private card belonging to another household', () => {
		const { db, alice, bob } = setup();
		createCard(db, bob, { title: 'secret rendition plan', visibility: 'private' });
		expect(search(db, alice, 'rendition').cards).toHaveLength(0);
		expect(search(db, bob, 'rendition').cards).toHaveLength(1);
	});

	it('surfaces a private card to an assignee, matching the card view', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, bob, { title: 'secret rendition plan', visibility: 'private' });
		assignCard(db, bob, card.id, alice.id);
		expect(search(db, alice, 'rendition').cards).toHaveLength(1);
	});

	it('never surfaces a private standalone document belonging to someone else', () => {
		const { db, alice, bob } = setup();
		createDoc(db, bob, { title: 'runbook', visibility: 'private' });
		expect(search(db, alice, 'runbook').docs).toHaveLength(0);
		expect(search(db, bob, 'runbook').docs).toHaveLength(1);
	});

	it('hides a private board from results while its public card stays findable', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'atlas board', visibility: 'private' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		createCard(db, bob, { title: 'atlas migration', columnId: column.id, visibility: 'public' });
		const results = search(db, alice, 'atlas');
		expect(results.boards).toHaveLength(0);
		expect(results.cards.map((c) => c.title)).toEqual(['atlas migration']);
	});

	it('surfaces private cards through a public board, but never link-shared items', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'nimbus board', visibility: 'public' });
		const column = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		createCard(db, bob, { title: 'nimbus rollout', columnId: column.id }); // default private
		createCard(db, bob, { title: 'nimbus appendix', visibility: 'link-read' });
		const results = search(db, alice, 'nimbus');
		// placement on a public board is publication…
		expect(results.cards.map((c) => c.title)).toEqual(['nimbus rollout']);
		// …but a link-share is not: listing its id would BE sharing it
		expect(results.boards.map((b) => b.title)).toEqual(['nimbus board']);
	});

	it('treats LIKE wildcards as literal characters', () => {
		const { db, alice } = setup();
		createCard(db, alice, { title: '100% coverage' });
		createCard(db, alice, { title: 'coverage report' });
		// Unescaped, '100%' would prefix-match and '_' would match any char.
		expect(search(db, alice, '100%').cards.map((c) => c.title)).toEqual(['100% coverage']);
		expect(search(db, alice, '10_').cards).toHaveLength(0);
	});

	it('excludes archived boards and cards', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'atlas board' });
		const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		const card = createCard(db, alice, { title: 'atlas task', columnId: column.id });
		expect(search(db, alice, 'atlas').total).toBe(2);

		archiveBoard(db, alice, board.id);
		archiveCard(db, alice, card.id);
		expect(search(db, alice, 'atlas').total).toBe(0);
	});

	it('finds words in any order, split between the title and the body', () => {
		const { db, alice } = setup();
		createDoc(db, alice, { title: 'Garden: watering checklist' });
		createDoc(db, alice, {
			title: 'Garden notes',
			content: `Garden notes. ${'Water the roses. '.repeat(20)}See the checklist for spring.`
		});
		createDoc(db, alice, { title: 'Garden tools' });

		const results = search(db, alice, 'checklist garden');
		expect(results.docs.map((doc) => [doc.title, doc.inTitle])).toEqual([
			['Garden: watering checklist', true],
			['Garden notes', false]
		]);
		expect(results.docs[1].snippet).toContain('checklist');
	});

	it('keeps a title match when more than a page of bodies match too', () => {
		const { db, alice } = setup();
		createDoc(db, alice, { title: 'The harvest' });
		for (let n = 0; n < 25; n++) {
			createDoc(db, alice, { title: `Note ${n}`, content: 'after the harvest' });
		}
		const results = search(db, alice, 'harvest');
		expect(results.docs).toHaveLength(20);
		expect(results.docs[0].title).toBe('The harvest');
		expect(results.total).toBe(26);
	});
});
