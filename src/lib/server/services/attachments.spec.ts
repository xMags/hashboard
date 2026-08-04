import { existsSync, mkdtempSync, readFileSync, rmSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { afterAll, beforeAll, describe, expect, it } from 'vitest';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import { testDb } from '../db/testing';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { attachmentRoot } from '../storage';
import { cardFeed } from './activity';
import {
	addAttachment,
	deleteAttachment,
	getAttachment,
	listCardAttachments,
	listDocAttachments
} from './attachments';
import { createBoard } from './boards';
import { assignCard, createCard, getCardWithDoc } from './cards';
import { createColumn } from './columns';
import { createDoc, deleteDoc } from './docs';
import { linkDoc } from './links';
import { createAgent, ensureHumanFromOidc, getPrincipal } from './principals';

// The bytes go to a real directory: the point of these tests is the pairing of
// row and file, and a mocked filesystem would verify the mock.
let root: string;

beforeAll(() => {
	root = mkdtempSync(join(tmpdir(), 'hb-attachments-'));
	process.env.ATTACHMENTS_DIR = root;
	// Asserted, not assumed. When this override silently failed, the service and
	// the assertions below both fell back to the same default directory, so the
	// suite stayed green while writing its fixtures into the repository.
	expect(attachmentRoot()).toBe(root);
});

afterAll(() => {
	delete process.env.ATTACHMENTS_DIR;
	rmSync(root, { recursive: true, force: true });
});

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
	const guest = getPrincipal(db, GUEST_PRINCIPAL_ID);
	return { db, alice, bob, guest };
}

const bytes = (text: string) => new TextEncoder().encode(text);

/** The file behind an attachment id, as storage.ts lays it out. */
function blobPath(id: string) {
	return join(attachmentRoot(), id.slice(0, 2), id);
}

describe('addAttachment', () => {
	it('stores the row and the bytes together', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'notes.txt',
			bytes: bytes('hello')
		});
		expect(attachment.size).toBe(5);
		expect(attachment.contentType).toBe('text/plain');
		expect(readFileSync(blobPath(attachment.id), 'utf8')).toBe('hello');
		expect(listCardAttachments(db, alice, card.id).map((a) => a.id)).toEqual([attachment.id]);
	});

	it('decides the content type from the name, never from the caller', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const png = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'shot.PNG',
			bytes: bytes('x')
		});
		const unknown = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'firmware.bin',
			bytes: bytes('x')
		});
		expect(png.contentType).toBe('image/png');
		expect(unknown.contentType).toBe('application/octet-stream');
	});

	it('sanitizes the filename and never lets it reach the path', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: '../../etc/passwd',
			bytes: bytes('x')
		});
		expect(attachment.filename).toBe('passwd');
		// The path comes from the id regardless, which is the actual guarantee.
		expect(blobPath(attachment.id).startsWith(attachmentRoot())).toBe(true);
	});

	it('requires exactly one subject', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const doc = createDoc(db, alice, { title: 'spec' });
		expect(() => addAttachment(db, alice, { filename: 'a.txt', bytes: bytes('x') })).toThrowError(
			ValidationError
		);
		expect(() =>
			addAttachment(db, alice, {
				cardId: card.id,
				docId: doc.id,
				filename: 'a.txt',
				bytes: bytes('x')
			})
		).toThrowError(ValidationError);
	});

	it('refuses a card description — the file belongs to the card', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const { doc } = getCardWithDoc(db, alice, card.id);
		expect(() =>
			addAttachment(db, alice, { docId: doc.id, filename: 'a.txt', bytes: bytes('x') })
		).toThrowError(ValidationError);
	});

	it('refuses an empty file', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		expect(() =>
			addAttachment(db, alice, { cardId: card.id, filename: 'a.txt', bytes: new Uint8Array(0) })
		).toThrowError(ValidationError);
	});

	it('enforces the configured size ceiling', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		process.env.MAX_UPLOAD_MB = '0.001'; // 1048 bytes
		try {
			expect(() =>
				addAttachment(db, alice, {
					cardId: card.id,
					filename: 'big.txt',
					bytes: new Uint8Array(2000)
				})
			).toThrowError(ValidationError);
		} finally {
			delete process.env.MAX_UPLOAD_MB;
		}
	});

	it('records the upload on the card feed, with the board attached', () => {
		const { db, alice } = setup();
		const board = createBoard(db, alice, { name: 'b' });
		const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		const card = createCard(db, alice, { title: 'card', columnId: column.id });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		const event = cardFeed(db, card.id).find((e) => e.type === 'attachment.added');
		expect(event?.boardId).toBe(board.id);
		expect((event!.data as { attachmentId: string }).attachmentId).toBe(attachment.id);
	});
});

describe('reading an attachment follows the subject', () => {
	it('hides files on a card the viewer cannot read', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'secret', visibility: 'private' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(() => getAttachment(db, bob, attachment.id)).toThrowError(NotFoundError);
		expect(() => listCardAttachments(db, bob, card.id)).toThrowError(NotFoundError);
	});

	it("reports the ATTACHMENT as missing, not the card — the subject's existence stays hidden", () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'secret', visibility: 'private' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(() => getAttachment(db, bob, attachment.id)).toThrowError('attachment not found');
	});

	it('opens to anyone holding a link-read card id — the point predicate answers for the world', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'shared', visibility: 'link-read' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(getAttachment(db, bob, attachment.id).id).toBe(attachment.id);
	});

	it('rides the board cascade', () => {
		const { db, alice, bob } = setup();
		const board = createBoard(db, alice, { name: 'open', visibility: 'public' });
		const column = createColumn(db, alice, { boardId: board.id, name: 'todo' });
		const card = createCard(db, alice, {
			title: 'card',
			columnId: column.id,
			visibility: 'private'
		});
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(getAttachment(db, bob, attachment.id).id).toBe(attachment.id);
	});

	it('opens a private card to its assignees', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'yours', visibility: 'private' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		assignCard(db, alice, card.id, bob.id);
		expect(getAttachment(db, bob, attachment.id).id).toBe(attachment.id);
	});
});

describe('uploading requires write on the subject', () => {
	it('refuses a reader of a link-read card', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'read only', visibility: 'link-read' });
		expect(() =>
			addAttachment(db, bob, { cardId: card.id, filename: 'a.txt', bytes: bytes('x') })
		).toThrowError(ForbiddenError);
	});

	it('allows anyone on a link-write card', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'open', visibility: 'link-write' });
		const attachment = addAttachment(db, bob, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(attachment.createdBy).toBe(bob.id);
	});

	it('hides a private card entirely rather than refusing the write', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'secret', visibility: 'private' });
		expect(() =>
			addAttachment(db, bob, { cardId: card.id, filename: 'a.txt', bytes: bytes('x') })
		).toThrowError(NotFoundError);
	});

	it('lets a household agent attach what its owner could', () => {
		const { db, alice } = setup();
		const agent = createAgent(db, alice, { displayName: 'Alice Agent' });
		const card = createCard(db, alice, { title: 'card', visibility: 'private' });
		const attachment = addAttachment(db, agent, {
			cardId: card.id,
			filename: 'report.md',
			bytes: bytes('# report')
		});
		// Authorization through the owner, attribution to the agent itself.
		expect(attachment.createdBy).toBe(agent.id);
	});
});

describe('Guest uploads', () => {
	it('may attach to a link-write card, under the anonymous ceiling', () => {
		const { db, alice, guest } = setup();
		const card = createCard(db, alice, { title: 'open', visibility: 'link-write' });
		const attachment = addAttachment(db, guest, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(attachment.createdBy).toBe(GUEST_PRINCIPAL_ID);
		expect(() =>
			addAttachment(db, guest, {
				cardId: card.id,
				filename: 'big.bin',
				bytes: new Uint8Array(6 * 1024 * 1024)
			})
		).toThrowError(ValidationError);
	});

	it('leaves an anonymous upload removable by the card owner', () => {
		const { db, alice, guest } = setup();
		const card = createCard(db, alice, { title: 'open', visibility: 'link-write' });
		const attachment = addAttachment(db, guest, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		// Guest's household is empty, so nobody is ever "the uploader" here — the
		// moderation leg is the only path by which this file goes away.
		deleteAttachment(db, alice, attachment.id);
		expect(listCardAttachments(db, alice, card.id)).toHaveLength(0);
	});
});

describe('deleteAttachment', () => {
	it('removes the row and the bytes', () => {
		const { db, alice } = setup();
		const card = createCard(db, alice, { title: 'card' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		deleteAttachment(db, alice, attachment.id);
		expect(listCardAttachments(db, alice, card.id)).toHaveLength(0);
		expect(existsSync(blobPath(attachment.id))).toBe(false);
		expect(cardFeed(db, card.id).some((e) => e.type === 'attachment.removed')).toBe(true);
	});

	it('lets the uploader remove their own file from someone else’s card', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'open', visibility: 'link-write' });
		const attachment = addAttachment(db, bob, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		deleteAttachment(db, bob, attachment.id);
		expect(listCardAttachments(db, alice, card.id)).toHaveLength(0);
	});

	it('refuses a stranger who merely holds the link', () => {
		const { db, alice, bob } = setup();
		const card = createCard(db, alice, { title: 'open', visibility: 'link-write' });
		const attachment = addAttachment(db, alice, {
			cardId: card.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		// bob may write the card, but removing someone else's file is not a write.
		expect(() => deleteAttachment(db, bob, attachment.id)).toThrowError(ForbiddenError);
	});
});

describe('standalone document attachments', () => {
	it('stores, lists and cascades with the doc', () => {
		const { db, alice, bob } = setup();
		const doc = createDoc(db, alice, { title: 'spec', visibility: 'private' });
		const attachment = addAttachment(db, alice, {
			docId: doc.id,
			filename: 'diagram.png',
			bytes: bytes('x')
		});
		expect(listDocAttachments(db, alice, doc.id).map((a) => a.id)).toEqual([attachment.id]);
		expect(() => getAttachment(db, bob, attachment.id)).toThrowError(NotFoundError);

		// A card's grant reaches the docs it links, and the files they carry.
		const card = createCard(db, alice, { title: 'public', visibility: 'public' });
		linkDoc(db, alice, { cardId: card.id, docId: doc.id });
		expect(getAttachment(db, bob, attachment.id).id).toBe(attachment.id);
	});

	it('deleteDoc takes the bytes with it', () => {
		const { db, alice } = setup();
		const doc = createDoc(db, alice, { title: 'spec' });
		const attachment = addAttachment(db, alice, {
			docId: doc.id,
			filename: 'a.txt',
			bytes: bytes('x')
		});
		expect(existsSync(blobPath(attachment.id))).toBe(true);
		deleteDoc(db, alice, doc.id);
		expect(existsSync(blobPath(attachment.id))).toBe(false);
	});
});
