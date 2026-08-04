import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import { createBoard } from '../services/boards';
import { createCard, getCardWithDoc } from '../services/cards';
import { createColumn } from '../services/columns';
import { addComment } from '../services/comments';
import { createDoc } from '../services/docs';
import { ensureHumanFromOidc } from '../services/principals';
import { renderBoardMarkdown, renderCardMarkdown, renderDocMarkdown } from './markdown';

function setup() {
	const db = testDb();
	const alice = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	return { db, alice };
}

describe('renderDocMarkdown', () => {
	it('emits frontmatter with the version needed for round-trip saves', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'Spec "v1"', content: '# Body' });
		const md = renderDocMarkdown(doc);
		expect(md.startsWith('---\n')).toBe(true);
		expect(md).toContain('version: 0');
		expect(md).toContain('type: "doc"');
		expect(md).toContain('title: "Spec \\"v1\\""'); // quotes escaped in YAML
		expect(md).toContain('# Body');
	});
});

describe('renderCardMarkdown', () => {
	it('renders title, doc content, and comments with attribution', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'Fix login', content: 'Steps here' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		const comment = addComment(db, alice, { cardId: card.id, body: 'On it' });
		const md = renderCardMarkdown({
			card,
			doc,
			labels: [],
			assignees: [alice],
			linkedDocs: [],
			attachments: [],
			comments: [{ comment, author: alice }]
		});
		expect(md).toContain('# Fix login');
		expect(md).toContain('Steps here');
		expect(md).toContain('assignees: ["Alice"]');
		expect(md).toContain('## Comments');
		expect(md).toContain('**Alice**');
		expect(md).toContain('On it');
		expect(md).not.toContain('## Linked documents'); // omitted when empty
	});

	it('lists linked documents as .md-appendable relative links', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'Fix login' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		const spec = createDoc(db, alice, { title: 'Auth spec' });
		const md = renderCardMarkdown({
			card,
			doc,
			labels: [],
			assignees: [],
			linkedDocs: [{ id: spec.id, title: spec.title }],
			attachments: [],
			comments: []
		});
		expect(md).toContain(`linked_docs: ["/docs/${spec.id}.md"]`);
		expect(md).toContain('## Linked documents');
		expect(md).toContain(`- [Auth spec](/docs/${spec.id}.md)`);
	});

	it('lists attachments in frontmatter and in the body, embedding images', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'Fix login' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		const md = renderCardMarkdown({
			card,
			doc,
			labels: [],
			assignees: [],
			linkedDocs: [],
			attachments: [
				{ id: 'file-1', filename: 'trace.log', size: 2048, contentType: 'text/plain' },
				{ id: 'file-2', filename: 'screenshot.png', size: 143_000, contentType: 'image/png' },
				// An SVG is an image by extension but is never served inline, so it
				// must be a plain link — embedding it would promise a picture the
				// server deliberately sends as a download.
				{ id: 'file-3', filename: 'diagram.svg', size: 900, contentType: 'image/svg+xml' }
			],
			comments: []
		});
		// Bytes, not a rendition — no `.md` suffix on these, unlike every other
		// link a rendition emits.
		expect(md).toContain(
			'attachments: ["/attachments/file-1", "/attachments/file-2", "/attachments/file-3"]'
		);
		expect(md).toContain('## Attachments');
		expect(md).toContain('- [trace.log](/attachments/file-1) (2.0 KB)');
		// An image is written as an embed so a markdown reader shows the picture.
		expect(md).toContain('- ![screenshot.png](/attachments/file-2) (143 KB)');
		expect(md).toContain('- [diagram.svg](/attachments/file-3) (900 B)');
	});
});

describe('renderDocMarkdown backlinks', () => {
	it('carries linked cards in frontmatter only — the body must round-trip clean', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'Spec', content: 'Body' });
		const md = renderDocMarkdown(doc, [{ id: 'card-1' }]);
		expect(md).toContain('linked_cards: ["/cards/card-1.md"]');
		expect(md).not.toContain('## Linked'); // no body section, ever
	});
});

describe('renderBoardMarkdown', () => {
	it('groups cards under columns with .md-appendable relative links', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'Project' });
		const todo = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		createColumn(db, alice, { boardId: board.id, name: 'done' });
		const card = createCard(db, alice, { title: 'Task one', columnId: todo.id });
		const md = renderBoardMarkdown({
			board,
			columns: [todo],
			cards: [card]
		});
		expect(md).toContain('# Project');
		expect(md).toContain('## todo');
		expect(md).toContain(`- [Task one](/cards/${card.id}.md)`);
	});
});
