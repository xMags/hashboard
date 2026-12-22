import { Client } from '@modelcontextprotocol/sdk/client/index.js';
import { InMemoryTransport } from '@modelcontextprotocol/sdk/inMemory.js';
import { describe, expect, it } from 'vitest';
import { testDb } from '../db/testing';
import type { Actor } from '../services/access';
import { archiveBoard, createBoard } from '../services/boards';
import { ensureHumanFromOidc } from '../services/principals';
import { buildMcpServer } from './server';

// The MCP surface is thin adapters over tested services, so these are smoke
// tests of the SEAM: every tool registers (a name collision or bad schema
// throws at build), the tool list matches what CLAUDE.md promises, and a few
// calls cross the wire end to end through a real client on the SDK's linked
// in-memory transport, the same protocol path the HTTP route drives.

type TextResult = { content: Array<{ type: string; text: string }>; isError?: boolean };

function setup() {
	const db = testDb();
	const actor = ensureHumanFromOidc(db, {
		subject: 'alice',
		email: 'alice@example.com',
		displayName: 'Alice'
	});
	return { db, actor };
}

async function connect(db: ReturnType<typeof testDb>, actor: Actor): Promise<Client> {
	const server = buildMcpServer(db, actor);
	const [clientTransport, serverTransport] = InMemoryTransport.createLinkedPair();
	const client = new Client({ name: 'spec', version: '0.0.0' });
	await Promise.all([server.connect(serverTransport), client.connect(clientTransport)]);
	return client;
}

describe('mcp server', () => {
	it('registers the documented tool surface', async () => {
		const { db, actor } = setup();
		const client = await connect(db, actor);
		const { tools } = await client.listTools();
		const names = tools.map((t) => t.name);

		expect(new Set(names).size).toBe(names.length);
		// CLAUDE.md states this number; a tool added or removed must change both.
		expect(names.length).toBe(56);
		// The visibility setter is named for what it does; the old generic name
		// invited content edits whose extra arguments would be silently dropped.
		expect(names).toContain('set_doc_visibility');
		expect(names).not.toContain('update_doc');
		// Every archive/unarchive pair is complete, and archived items are
		// discoverable without leaving MCP.
		for (const tool of [
			'archive_board',
			'unarchive_board',
			'archive_card',
			'unarchive_card',
			'archive_column',
			'unarchive_column',
			'get_board_archive'
		]) {
			expect(names).toContain(tool);
		}
		for (const tool of tools) {
			expect(tool.description, `${tool.name} has a description`).toBeTruthy();
		}
	});

	it('answers whoami with the bound actor', async () => {
		const { db, actor } = setup();
		const client = await connect(db, actor);
		const result = (await client.callTool({ name: 'whoami', arguments: {} })) as TextResult;
		expect(result.isError).toBeFalsy();
		expect(result.content[0].text).toContain(actor.id);
		expect(result.content[0].text).toContain('Alice');
	});

	it('round-trips a board through create, archive and archived listing', async () => {
		const { db, actor } = setup();
		const client = await connect(db, actor);

		const created = (await client.callTool({
			name: 'create_board',
			arguments: { name: 'release' }
		})) as TextResult;
		const board = JSON.parse(created.content[0].text);
		expect(board.visibility).toBe('private');

		await client.callTool({ name: 'archive_board', arguments: { boardId: board.id } });
		const live = (await client.callTool({ name: 'list_boards', arguments: {} })) as TextResult;
		expect(live.content[0].text).not.toContain(board.id);
		const archived = (await client.callTool({
			name: 'list_boards',
			arguments: { archived: true }
		})) as TextResult;
		expect(archived.content[0].text).toContain(board.id);

		const feed = (await client.callTool({
			name: 'get_activity',
			arguments: { boardId: board.id }
		})) as TextResult;
		expect(feed.content[0].text).toContain('board.archived');
	});

	it('maps service errors to tool errors instead of protocol failures', async () => {
		const { db, actor } = setup();
		const client = await connect(db, actor);
		const result = (await client.callTool({
			name: 'get_card',
			arguments: { cardId: 'no-such-card' }
		})) as TextResult;
		expect(result.isError).toBe(true);
		expect(result.content[0].text).toMatch(/^Error:/);
	});

	it('hides admin data from non-admins but serves the settings read to admins', async () => {
		const { db, actor } = setup();
		// Alice is the first human: ensureHumanFromOidc bootstrap semantics vary,
		// so derive expectations from the actual role rather than assuming.
		const client = await connect(db, actor);
		const result = (await client.callTool({
			name: 'admin_get_settings',
			arguments: {}
		})) as TextResult;
		if (actor.role === 'user') {
			expect(result.isError).toBe(true);
		} else {
			expect(result.isError).toBeFalsy();
			expect(JSON.parse(result.content[0].text)).toHaveProperty('registrationEnabled');
		}
	});

	it('lets an agent choose a board icon and refuses one outside the set', async () => {
		const { db, actor } = setup();
		const client = await connect(db, actor);
		const created = (await client.callTool({
			name: 'create_board',
			arguments: { name: 'Media server', icon: 'server', color: 'blue' }
		})) as TextResult;
		const board = JSON.parse(created.content[0].text);
		expect(board).toMatchObject({ icon: 'server', color: 'blue' });

		const refused = (await client.callTool({
			name: 'update_board',
			arguments: { boardId: board.id, icon: '<svg onload=alert(1)>' }
		})) as TextResult;
		expect(refused.isError).toBe(true);

		const list = (await client.callTool({ name: 'list_boards', arguments: {} })) as TextResult;
		expect(list.content[0].text).toContain('icon: server, color: blue');
	});

	it('keeps a second actor from seeing a private board through any read tool', async () => {
		const { db, actor } = setup();
		const board = createBoard(db, actor, { name: 'secret' });
		archiveBoard(db, actor, board.id);
		const outsider = ensureHumanFromOidc(db, {
			subject: 'bob',
			email: 'bob@example.com',
			displayName: 'Bob'
		});
		const client = await connect(db, outsider);
		for (const call of [
			{ name: 'get_board', arguments: { boardId: board.id } },
			{ name: 'get_board_archive', arguments: { boardId: board.id } },
			{ name: 'get_activity', arguments: { boardId: board.id } }
		]) {
			const result = (await client.callTool(call)) as TextResult;
			expect(result.isError, `${call.name} refuses`).toBe(true);
		}
		const archivedList = (await client.callTool({
			name: 'list_boards',
			arguments: { archived: true }
		})) as TextResult;
		expect(archivedList.content[0].text).not.toContain(board.id);
	});
});
