import { eq } from 'drizzle-orm';
import { describe, expect, it } from 'vitest';
import { docs as docsTable } from '../db/schema';
import { testDb } from '../db/testing';
import { createBoard } from './boards';
import { assignCard, createCard, getCardWithDoc, moveCard } from './cards';
import { createColumn } from './columns';
import { createDoc, deleteDoc, saveDoc } from './docs';
import { recentFeed } from './feed';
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
	const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
	return { db, alice, bob, agent };
}

describe('recentFeed', () => {
	it('attributes an event to the agent that performed it, not its owner', () => {
		const { db, alice, agent } = setup();
		createCard(db, agent, { title: 'agent card' });
		const [item] = recentFeed(db, alice);
		expect(item.actor.id).toBe(agent.id);
		expect(item.actor.kind).toBe('agent');
		expect(item.subject).toEqual({ type: 'card', id: expect.any(String), title: 'agent card' });
	});

	it('hides events about a private card from another household', () => {
		const { db, alice, bob } = setup();
		createCard(db, bob, { title: 'bob secret', visibility: 'private' });
		expect(recentFeed(db, alice)).toHaveLength(0);
		expect(recentFeed(db, bob)).toHaveLength(1);
	});

	it('shows a private card event once the viewer is assigned (assignment is sharing)', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, bob, { title: 'bob secret', visibility: 'private' });
		expect(recentFeed(db, alice)).toHaveLength(0);
		assignCard(db, bob, card.id, alice.id);
		expect(recentFeed(db, alice).map((i) => i.subject?.title)).toContain('bob secret');
	});

	it('shows events for private cards on a public board — placement is publication', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, bob, { name: 'public board', visibility: 'public' });
		const todo = createColumn(db, bob, { boardId: board.id, name: 'todo' });
		const doing = createColumn(db, bob, { boardId: board.id, name: 'doing' });
		const secret = createCard(db, bob, {
			title: 'default private task',
			columnId: todo.id
		});
		moveCard(db, bob, secret.id, { columnId: doing.id });

		const titles = recentFeed(db, alice, 50).map((i) => i.subject?.title);
		expect(titles).toContain('public board');
		expect(titles).toContain('default private task');
	});

	it('never surfaces link-shared items — the feed is a discovery surface and ids are capabilities', () => {
		const { db, alice, bob } = setup();
		createCard(db, bob, { title: 'shared by link', visibility: 'link-read' });
		createCard(db, bob, { title: 'writable by link', visibility: 'link-write' });
		expect(recentFeed(db, alice)).toHaveLength(0);
		expect(recentFeed(db, bob)).toHaveLength(2);
	});

	it('keeps an object-less event (a deletion) inside the acting household', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, bob, { title: 'bob notes', visibility: 'private' });
		deleteDoc(db, bob, doc.id);
		// doc.deleted carries the title in `data` and has no surviving docId.
		expect(recentFeed(db, alice, 50).some((i) => i.entry.type === 'doc.deleted')).toBe(false);
		expect(recentFeed(db, bob, 50).some((i) => i.entry.type === 'doc.deleted')).toBe(true);
	});

	it('returns newest first and honours the limit', () => {
		const { db, alice } = setup();
		for (let i = 0; i < 5; i++) createCard(db, alice, { title: `card ${i}` });
		const feed = recentFeed(db, alice, 3);
		expect(feed).toHaveLength(3);
		const times = feed.map((i) => i.entry.createdAt.getTime());
		expect([...times].sort((a, b) => b - a)).toEqual(times);
	});

	it('names a card description after its card, not "Untitled"', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'Ship the MCP layer' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		// A card doc carries a NULL title by design — the title lives on the
		// card — so the naive fallback rendered the app's most common event as
		// "edited Untitled".
		saveDoc(db, alice, { id: doc.id, baseVersion: doc.version, content: 'body' });
		const edit = recentFeed(db, alice, 10).find((i) => i.entry.type === 'doc.edited');
		expect(edit?.subject).toEqual({ type: 'doc', id: doc.id, title: 'Ship the MCP layer' });
	});

	it('still says "Untitled" for a standalone document with no title', () => {
		const { db, alice } = setup();
		// Standalone docs are created with a title, so reach past the service to
		// produce the one case that legitimately has none.
		const doc = createDoc(db, alice, { title: 'temporary' });
		db.update(docsTable).set({ title: null }).where(eq(docsTable.id, doc.id)).run();
		saveDoc(db, alice, { id: doc.id, baseVersion: doc.version, content: 'body' });
		const edit = recentFeed(db, alice, 10).find((i) => i.entry.type === 'doc.edited');
		expect(edit?.subject?.title).toBe('Untitled');
	});

	it('pages past invisible rows to fill the limit', () => {
		const { db, alice, bob } = setup();
		// Alice's event goes in FIRST so it is the oldest, then gets buried under
		// more than one internal page (PAGE = 120) of events she cannot see. A
		// single-pass implementation would return an empty feed here.
		createCard(db, alice, { title: 'alice card' });
		for (let i = 0; i < 150; i++) {
			createCard(db, bob, { title: `bob ${i}`, visibility: 'private' });
		}
		const feed = recentFeed(db, alice, 20);
		expect(feed.map((i) => i.subject?.title)).toContain('alice card');
		expect(feed.every((i) => !i.subject?.title?.startsWith('bob '))).toBe(true);
	});
});
