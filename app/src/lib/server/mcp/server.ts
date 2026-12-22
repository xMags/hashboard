import { McpServer } from '@modelcontextprotocol/sdk/server/mcp.js';
import { z } from 'zod';
import type { Db } from '../db/client';
import { ConflictError, ServiceError, ValidationError } from '../errors';
import { parseDate } from '../api';
import { BoardColor, BoardIcon } from '../api-schemas';
import { fileSize } from '../../format';
import { renderRendition } from '../renditions/negotiate';
import { MAX_AVATAR_BYTES, MCP_MAX_UPLOAD_BYTES } from '../uploads';
import { assertInstanceAdmin, type Actor } from '../services/access';
import { boardFeed, cardFeed, docFeed } from '../services/activity';
import {
	addAttachment,
	deleteAttachment,
	listCardAttachments,
	listDocAttachments
} from '../services/attachments';
import { listUsers, setRole } from '../services/admin';
import {
	archiveBoard,
	createBoard,
	getBoard,
	listArchivedBoards,
	listBoards,
	unarchiveBoard,
	updateBoard
} from '../services/boards';
import {
	addLabelToCard,
	archiveCard,
	assignCard,
	createCard,
	detachCard,
	getCard,
	listArchivedCards,
	listLooseCards,
	moveCard,
	removeLabelFromCard,
	unarchiveCard,
	unassignCard,
	updateCard
} from '../services/cards';
import {
	archiveColumn,
	createColumn,
	listArchivedColumns,
	listColumns,
	moveColumn,
	renameColumn,
	unarchiveColumn
} from '../services/columns';
import { addComment, deleteComment } from '../services/comments';
import {
	createDoc,
	deleteDoc,
	getDoc,
	listDocs,
	listRevisions,
	saveDoc,
	setDocVisibility
} from '../services/docs';
import { createInvite, deleteInvite, listInvites } from '../services/invites';
import { createLabel, deleteLabel, listLabels, updateLabel } from '../services/labels';
import { linkDoc, unlinkDoc } from '../services/links';
import { listPrincipals, removeAgentAvatar, setAgentAvatar } from '../services/principals';
import { search, type SearchHit } from '../services/search';
import { getInstanceSettings, updateInstanceSettings } from '../services/settings';

const VISIBILITY = z.enum(['public', 'link-read', 'link-write', 'private']);

const BOARD_ICON = BoardIcon.nullable()
	.optional()
	.describe('The picture beside the board in lists; null shows its first letter.');
const BOARD_COLOR = BoardColor.nullable()
	.optional()
	.describe("The icon's colour; null picks one automatically.");

type ToolResult = { content: Array<{ type: 'text'; text: string }>; isError?: boolean };

function text(value: string): ToolResult {
	return { content: [{ type: 'text', text: value }] };
}

function jsonText(value: unknown): ToolResult {
	return text(JSON.stringify(value, null, 2));
}

/** Service errors become MCP tool errors the model can read and react to. */
/**
 * Decode a tool's base64 payload. `Buffer.from` never throws on malformed
 * base64 (it silently decodes garbage), so the shape is checked first.
 */
function decodeBase64(contentBase64: string): Buffer {
	const normalized = contentBase64.replace(/\s+/g, '');
	if (!/^[A-Za-z0-9+/]*={0,2}$/.test(normalized) || normalized.length % 4 !== 0) {
		throw new ValidationError('contentBase64 is not valid base64');
	}
	return Buffer.from(normalized, 'base64');
}

function guard<A extends unknown[]>(fn: (...args: A) => ToolResult | Promise<ToolResult>) {
	return async (...args: A): Promise<ToolResult> => {
		try {
			return await fn(...args);
		} catch (e) {
			if (e instanceof ConflictError) {
				return {
					content: [
						{
							type: 'text',
							text: `Conflict: ${e.message}${e.currentVersion !== undefined ? ` (currentVersion: ${e.currentVersion})` : ''}`
						}
					],
					isError: true
				};
			}
			if (e instanceof ServiceError) {
				return { content: [{ type: 'text', text: `Error: ${e.message}` }], isError: true };
			}
			throw e;
		}
	};
}

/**
 * One MCP server per request, bound to the authenticated actor (stateless
 * streamable HTTP). Read tools return the same markdown renditions the .md
 * URLs serve, so agents see one format everywhere; frontmatter carries the
 * ids and doc versions needed for follow-up calls.
 */
export function buildMcpServer(db: Db, actor: Actor): McpServer {
	const server = new McpServer({ name: 'hashboard', version: '1.0.0' });

	const markdownOf = async (type: 'board' | 'card' | 'doc', id: string): Promise<ToolResult> => {
		const response = renderRendition(db, actor, { type, id }, 'markdown');
		return text(await response.text());
	};

	// --- identity ---

	server.registerTool(
		'whoami',
		{
			description:
				'The authenticated principal: your id (the one assign_card and attribution use), kind, and display name.'
		},
		guard(() =>
			text(
				`${actor.displayName} (id: ${actor.id}, ${actor.kind})` +
					(actor.kind === 'agent' ? `\nowner: ${actor.ownerId}` : `\nrole: ${actor.role}`)
			)
		)
	);

	// --- boards ---

	server.registerTool(
		'list_boards',
		{
			description:
				'List boards visible to you (name, id, visibility, icon and colour). archived=true lists your archived boards instead: the ids unarchive_board needs.',
			inputSchema: { archived: z.boolean().optional() }
		},
		guard(({ archived }) =>
			text(
				(archived ? listArchivedBoards(db, actor) : listBoards(db, actor))
					.map(
						(b) =>
							`- ${b.name} (id: ${b.id}, ${b.visibility}, icon: ${b.icon ?? 'none'}, color: ${b.color ?? 'auto'}) → /boards/${b.id}`
					)
					.join('\n') || (archived ? '(no archived boards)' : '(no boards)')
			)
		)
	);

	server.registerTool(
		'get_board',
		{
			description:
				'Full board view as markdown: columns with their cards, each linked as /cards/<id>.',
			inputSchema: { boardId: z.string() }
		},
		guard(({ boardId }) => markdownOf('board', boardId))
	);

	server.registerTool(
		'create_board',
		{
			description:
				'Create a board. Visibility defaults to private (you and assignees); link-read/link-write open it to anyone with the URL, public additionally lists it for every account (read-only for outsiders). Board grants cascade to its cards and their docs. Always choose an icon and color yourself: the icon that best says what the project or repository you are working on is, and a color your other boards do not use yet (list_boards shows them).',
			inputSchema: {
				name: z.string(),
				description: z.string().optional(),
				icon: BOARD_ICON,
				color: BOARD_COLOR,
				visibility: VISIBILITY.optional()
			}
		},
		guard((args) => jsonText(createBoard(db, actor, args)))
	);

	server.registerTool(
		'update_board',
		{
			description:
				'Update board fields (description null clears it). Visibility changes are creator-only; other fields need write (household or link-write). When the board of the project you are working on has no icon, set one that suits the project; leave an icon that is already there unless asked.',
			inputSchema: {
				boardId: z.string(),
				name: z.string().optional(),
				description: z.string().nullable().optional(),
				icon: BOARD_ICON,
				color: BOARD_COLOR,
				visibility: VISIBILITY.optional()
			}
		},
		guard(({ boardId, ...patch }) => jsonText(updateBoard(db, actor, boardId, patch)))
	);

	server.registerTool(
		'archive_board',
		{ description: 'Archive a board (creator-only).', inputSchema: { boardId: z.string() } },
		guard(({ boardId }) => jsonText(archiveBoard(db, actor, boardId)))
	);

	server.registerTool(
		'unarchive_board',
		{
			description: 'Restore an archived board (creator-only).',
			inputSchema: { boardId: z.string() }
		},
		guard(({ boardId }) => jsonText(unarchiveBoard(db, actor, boardId)))
	);

	server.registerTool(
		'get_board_archive',
		{
			description:
				"A board's archived columns and cards: the ids unarchive_column and unarchive_card need.",
			inputSchema: { boardId: z.string() }
		},
		guard(({ boardId }) =>
			jsonText({
				columns: listArchivedColumns(db, actor, boardId),
				cards: listArchivedCards(db, actor, boardId)
			})
		)
	);

	// --- columns ---

	server.registerTool(
		'create_column',
		{
			description: 'Add a column at the end of a board.',
			inputSchema: { boardId: z.string(), name: z.string() }
		},
		guard((args) => jsonText(createColumn(db, actor, args)))
	);

	server.registerTool(
		'list_columns',
		{ description: 'List the columns of a board in order.', inputSchema: { boardId: z.string() } },
		guard(({ boardId }) => jsonText(listColumns(db, actor, boardId)))
	);

	server.registerTool(
		'rename_column',
		{
			description: 'Rename a column.',
			inputSchema: { columnId: z.string(), name: z.string() }
		},
		guard(({ columnId, name }) => jsonText(renameColumn(db, actor, columnId, name)))
	);

	server.registerTool(
		'move_column',
		{
			description:
				'Reorder a column between prevId and nextId neighbors (omit one for that edge, both to move it to the end).',
			inputSchema: {
				columnId: z.string(),
				prevId: z.string().optional(),
				nextId: z.string().optional()
			}
		},
		guard(({ columnId, ...args }) => jsonText(moveColumn(db, actor, columnId, args)))
	);

	server.registerTool(
		'archive_column',
		{
			description:
				'Archive a column (board-creator-only). Its id stays discoverable via get_board_archive.',
			inputSchema: { columnId: z.string() }
		},
		guard(({ columnId }) => jsonText(archiveColumn(db, actor, columnId)))
	);

	server.registerTool(
		'unarchive_column',
		{
			description: 'Restore an archived column (board-creator-only).',
			inputSchema: { columnId: z.string() }
		},
		guard(({ columnId }) => jsonText(unarchiveColumn(db, actor, columnId)))
	);

	// --- cards ---

	server.registerTool(
		'create_card',
		{
			description:
				'Create a card. With columnId it lands at the end of that column; without it the card is loose (inbox) and can be placed later. content is the full-markdown description; dueAt is an ISO 8601 date. Visibility defaults to private.',
			inputSchema: {
				title: z.string(),
				columnId: z.string().optional(),
				content: z.string().optional(),
				visibility: VISIBILITY.optional(),
				dueAt: z.string().optional()
			}
		},
		guard(({ dueAt, ...args }) =>
			jsonText(createCard(db, actor, { ...args, dueAt: parseDate(dueAt) ?? undefined }))
		)
	);

	server.registerTool(
		'get_card',
		{
			description:
				'Full card as markdown: frontmatter (ids, doc version for save_doc, labels, assignees, linked_docs, attachment URLs), description, linked documents, attachments, comments.',
			inputSchema: { cardId: z.string() }
		},
		guard(({ cardId }) => markdownOf('card', cardId))
	);

	server.registerTool(
		'move_card',
		{
			description:
				'Place a card in a column, between prevId and nextId neighbors (omit both to append at the end).',
			inputSchema: {
				cardId: z.string(),
				columnId: z.string(),
				prevId: z.string().optional(),
				nextId: z.string().optional()
			}
		},
		guard(({ cardId, ...args }) => jsonText(moveCard(db, actor, cardId, args)))
	);

	server.registerTool(
		'detach_card',
		{
			description: 'Take a card off its board entirely; it becomes a loose card.',
			inputSchema: { cardId: z.string() }
		},
		guard(({ cardId }) => jsonText(detachCard(db, actor, cardId)))
	);

	server.registerTool(
		'update_card',
		{
			description:
				'Update card fields (title, dueAt ISO date or null to clear, visibility). Visibility changes are creator-only; other fields need write. Card description edits go through save_doc.',
			inputSchema: {
				cardId: z.string(),
				title: z.string().optional(),
				dueAt: z.string().nullable().optional(),
				visibility: VISIBILITY.optional()
			}
		},
		guard(({ cardId, dueAt, ...patch }) =>
			jsonText(updateCard(db, actor, cardId, { ...patch, dueAt: parseDate(dueAt) }))
		)
	);

	server.registerTool(
		'unarchive_card',
		{
			description: 'Restore an archived card (creator-only).',
			inputSchema: { cardId: z.string() }
		},
		guard(({ cardId }) => jsonText(unarchiveCard(db, actor, cardId)))
	);

	server.registerTool(
		'archive_card',
		{ description: 'Archive a card (creator-only).', inputSchema: { cardId: z.string() } },
		guard(({ cardId }) => jsonText(archiveCard(db, actor, cardId)))
	);

	server.registerTool(
		'assign_card',
		{
			description:
				'Assign a principal (human or agent) to a card, reserved for the card creator and current assignees. Assigning a private card shares it with them durably (survives visibility flips). The Guest principal cannot be assigned.',
			inputSchema: { cardId: z.string(), principalId: z.string() }
		},
		guard(({ cardId, principalId }) => {
			assignCard(db, actor, cardId, principalId);
			return text('assigned');
		})
	);

	server.registerTool(
		'unassign_card',
		{
			description: 'Remove a principal from a card.',
			inputSchema: { cardId: z.string(), principalId: z.string() }
		},
		guard(({ cardId, principalId }) => {
			unassignCard(db, actor, cardId, principalId);
			return text('unassigned');
		})
	);

	server.registerTool(
		'inbox',
		{
			description:
				"Your household's loose cards (created by or assigned to you/your agents). archived=true lists the archived loose cards instead: the corner of the archive that belongs to no board.",
			inputSchema: { archived: z.boolean().optional() }
		},
		guard(({ archived }) =>
			text(
				(archived ? listArchivedCards(db, actor, null) : listLooseCards(db, actor))
					.map((c) => `- ${c.title} (id: ${c.id}, ${c.visibility}) → /cards/${c.id}`)
					.join('\n') || (archived ? '(no archived loose cards)' : '(inbox empty)')
			)
		)
	);

	// --- docs ---

	server.registerTool(
		'create_doc',
		{
			description:
				'Create a standalone markdown document (not attached to a card), optionally filed under a board.',
			inputSchema: {
				title: z.string(),
				content: z.string().optional(),
				boardId: z.string().optional(),
				visibility: VISIBILITY.optional()
			}
		},
		guard((args) => jsonText(createDoc(db, actor, args)))
	);

	server.registerTool(
		'get_doc',
		{
			description:
				'A document as markdown with frontmatter; version is the baseVersion for save_doc, linked_cards lists cards referencing it, attachments lists its file URLs.',
			inputSchema: { docId: z.string() }
		},
		guard(({ docId }) => markdownOf('doc', docId))
	);

	server.registerTool(
		'save_doc',
		{
			description:
				'Save a document (card descriptions included; use the doc id from get_card frontmatter). baseVersion must match the version you read; a conflict error returns the currentVersion to re-read and retry.',
			inputSchema: {
				docId: z.string(),
				baseVersion: z.number().int().nonnegative(),
				content: z.string(),
				title: z.string().optional()
			}
		},
		guard(({ docId, ...args }) => jsonText(saveDoc(db, actor, { id: docId, ...args })))
	);

	server.registerTool(
		'set_doc_visibility',
		{
			description:
				"Change a standalone document's visibility and nothing else (creator-only; card descriptions inherit their card's). Content and title edits go through save_doc.",
			inputSchema: { docId: z.string(), visibility: VISIBILITY }
		},
		guard(({ docId, visibility }) =>
			jsonText(setDocVisibility(db, actor, { id: docId, visibility }))
		)
	);

	server.registerTool(
		'delete_doc',
		{
			description:
				'Permanently delete a standalone document (creator-only). Card description docs cannot be deleted; archive the card instead.',
			inputSchema: { docId: z.string() }
		},
		guard(({ docId }) => {
			deleteDoc(db, actor, docId);
			return text('deleted');
		})
	);

	server.registerTool(
		'list_docs',
		{
			description: 'List standalone documents visible to you, optionally filtered to a board.',
			inputSchema: { boardId: z.string().optional() }
		},
		guard(({ boardId }) =>
			text(
				listDocs(db, actor, { boardId })
					.map((d) => `- ${d.title} (id: ${d.id}, v${d.version}, ${d.visibility}) → /docs/${d.id}`)
					.join('\n') || '(no docs)'
			)
		)
	);

	server.registerTool(
		'list_revisions',
		{
			description:
				"A document's content snapshots, newest first: version, author, time and size, not the content itself. GET /api/v1/docs/<id>/revisions returns the full snapshots.",
			inputSchema: { docId: z.string() }
		},
		guard(({ docId }) =>
			text(
				listRevisions(db, actor, docId)
					.map(
						(r) =>
							`- v${r.version} by ${r.authorId} at ${r.createdAt.toISOString()} (${r.content.length} chars)`
					)
					.join('\n') || '(no revisions)'
			)
		)
	);

	// --- attachments ---

	server.registerTool(
		'list_attachments',
		{
			description:
				'Files attached to exactly one of a card or a standalone document. Fetch any of them at /attachments/<id>; embed one in a markdown document as ![alt](/attachments/<id>).',
			inputSchema: { cardId: z.string().optional(), docId: z.string().optional() }
		},
		guard(({ cardId, docId }) => {
			if (!cardId === !docId) {
				throw new ValidationError('pass exactly one of cardId or docId');
			}
			const files = cardId
				? listCardAttachments(db, actor, cardId)
				: listDocAttachments(db, actor, docId!);
			return text(
				files
					.map(
						(f) =>
							`- ${f.filename} (id: ${f.id}, ${f.contentType}, ${fileSize(f.size)}) → /attachments/${f.id}`
					)
					.join('\n') || '(no attachments)'
			);
		})
	);

	server.registerTool(
		'attach_file',
		{
			description:
				`Attach a file to exactly one of a card or a standalone document, with its content base64-encoded. Max ${Math.floor(MCP_MAX_UPLOAD_BYTES / 1024)} KB decoded; this path holds the whole payload in one message, so it is for reports, logs and diffs rather than bulk transfer. For anything larger, POST the raw bytes to /api/v1/cards/<id>/attachments?filename=NAME (or /api/v1/docs/<id>/...) with a binary content type such as application/octet-stream, NOT multipart/form-data, which the server rejects before routing. ` +
				"The stored content type is decided from the filename's extension. A card description cannot hold files; attach to the card itself.",
			inputSchema: {
				cardId: z.string().optional(),
				docId: z.string().optional(),
				filename: z.string(),
				contentBase64: z.string()
			}
		},
		guard(({ cardId, docId, filename, contentBase64 }) => {
			const bytes = decodeBase64(contentBase64);
			// Checked before the service's own ceiling so the message names the
			// MCP limit, which is the one this caller actually hit.
			if (bytes.byteLength > MCP_MAX_UPLOAD_BYTES) {
				throw new ValidationError(
					`content exceeds the ${Math.floor(MCP_MAX_UPLOAD_BYTES / 1024)} KB limit for MCP uploads; use the REST endpoint`
				);
			}
			return jsonText(
				addAttachment(db, actor, { cardId, docId, filename, bytes: new Uint8Array(bytes) })
			);
		})
	);

	server.registerTool(
		'delete_attachment',
		{
			description:
				"Remove an attached file. Allowed for the uploader's household, or the creator of the card/document it hangs off.",
			inputSchema: { attachmentId: z.string() }
		},
		guard(({ attachmentId }) => {
			deleteAttachment(db, actor, attachmentId);
			return text('removed');
		})
	);

	// --- comments, labels, directory ---

	server.registerTool(
		'add_comment',
		{
			description: 'Comment on exactly one of a card or a doc.',
			inputSchema: {
				cardId: z.string().optional(),
				docId: z.string().optional(),
				body: z.string()
			}
		},
		guard((args) => jsonText(addComment(db, actor, args)))
	);

	server.registerTool(
		'delete_comment',
		{
			description:
				"Delete a comment: allowed for the author's household, or the creator of the card/document it sits on (moderation).",
			inputSchema: { commentId: z.string() }
		},
		guard(({ commentId }) => {
			deleteComment(db, actor, commentId);
			return text('deleted');
		})
	);

	server.registerTool(
		'list_labels',
		{ description: 'The global label palette (labels apply to any card).' },
		guard(() =>
			text(
				listLabels(db)
					.map((l) => `- ${l.name} (id: ${l.id}, ${l.color})`)
					.join('\n') || '(no labels)'
			)
		)
	);

	server.registerTool(
		'create_label',
		{
			description: 'Add a label to the global palette. Names are unique instance-wide.',
			inputSchema: { name: z.string(), color: z.string() }
		},
		guard((args) => jsonText(createLabel(db, args)))
	);

	server.registerTool(
		'update_label',
		{
			description:
				'Rename or recolor a palette label; the change applies on every card it is attached to.',
			inputSchema: {
				labelId: z.string(),
				name: z.string().optional(),
				color: z.string().optional()
			}
		},
		guard(({ labelId, ...patch }) => jsonText(updateLabel(db, labelId, patch)))
	);

	server.registerTool(
		'delete_label',
		{
			description: 'Delete a palette label, detaching it from every card.',
			inputSchema: { labelId: z.string() }
		},
		guard(({ labelId }) => {
			deleteLabel(db, labelId);
			return text('deleted');
		})
	);

	server.registerTool(
		'add_label_to_card',
		{
			description: 'Attach a label from the global palette to a card.',
			inputSchema: { cardId: z.string(), labelId: z.string() }
		},
		guard(({ cardId, labelId }) => {
			addLabelToCard(db, actor, cardId, labelId);
			return text('labeled');
		})
	);

	server.registerTool(
		'remove_label_from_card',
		{
			description: 'Detach a label from a card (the label itself stays in the palette).',
			inputSchema: { cardId: z.string(), labelId: z.string() }
		},
		guard(({ cardId, labelId }) => {
			removeLabelFromCard(db, actor, cardId, labelId);
			return text('unlabeled');
		})
	);

	server.registerTool(
		'link_doc_to_card',
		{
			description:
				"Link a standalone document to a card (a reference, not ownership; card descriptions cannot be linked). Requires write on BOTH: a link publishes the card's sharing grants onto the document. Idempotent.",
			inputSchema: { cardId: z.string(), docId: z.string() }
		},
		guard(({ cardId, docId }) => {
			linkDoc(db, actor, { cardId, docId });
			return text('linked');
		})
	);

	server.registerTool(
		'unlink_doc_from_card',
		{
			description: 'Remove a document link from a card.',
			inputSchema: { cardId: z.string(), docId: z.string() }
		},
		guard(({ cardId, docId }) => {
			unlinkDoc(db, actor, { cardId, docId });
			return text('unlinked');
		})
	);

	server.registerTool(
		'list_principals',
		{
			description:
				'Workspace directory: all humans and agents, for assignment. Includes the synthetic Guest principal (anonymous link visitors); it cannot be assigned.'
		},
		guard(() =>
			text(
				listPrincipals(db)
					.map((p) => `- ${p.displayName} (id: ${p.id}, ${p.kind})`)
					.join('\n')
			)
		)
	);

	server.registerTool(
		'set_agent_avatar',
		{
			description: `Give one of your household's agents a picture, drawn instead of its initials wherever its name appears. A PNG, JPEG, WebP or GIF image, base64-encoded, up to ${MAX_AVATAR_BYTES / 1024} KB decoded; the format is read from the bytes. Replaces any picture it had.`,
			inputSchema: { agentId: z.string(), contentBase64: z.string() }
		},
		guard(({ agentId, contentBase64 }) => {
			const agent = setAgentAvatar(db, actor, agentId, new Uint8Array(decodeBase64(contentBase64)));
			return text(`picture set for ${agent.displayName}`);
		})
	);

	server.registerTool(
		'remove_agent_avatar',
		{
			description: "Remove an agent's picture; it is drawn with its initials again.",
			inputSchema: { agentId: z.string() }
		},
		guard(({ agentId }) => {
			const agent = removeAgentAvatar(db, actor, agentId);
			return text(`picture removed for ${agent.displayName}`);
		})
	);

	server.registerTool(
		'search',
		{
			description:
				'Search over boards (name/description), cards (title/description) and standalone documents (title/content). Every word has to appear, in any order; title matches come first. Visibility-filtered; min 2 characters.',
			inputSchema: { query: z.string() }
		},
		guard(({ query }) => {
			const results = search(db, actor, query);
			if (results.total === 0) return text('(no matches)');
			const lines: string[] = [];
			const group = (label: string, hits: SearchHit[], link: (hit: SearchHit) => string): void => {
				if (hits.length === 0) return;
				lines.push(`## ${label}`);
				for (const hit of hits) {
					const snippet = hit.snippet ? `: ${hit.snippet}` : '';
					lines.push(`- ${hit.title} (id: ${hit.id}) → ${link(hit)}${snippet}`);
				}
				lines.push('');
			};
			group('Boards', results.boards, (h) => `/boards/${h.id}`);
			group('Cards', results.cards, (h) => `/cards/${h.id}`);
			group('Documents', results.docs, (h) => `/docs/${h.id}`);
			return text(lines.join('\n').trimEnd());
		})
	);

	server.registerTool(
		'get_activity',
		{
			description:
				'Activity feed for exactly one of a board, card or document, newest first: who did what, when; data carries event-specific detail. Default 50 events.',
			inputSchema: {
				boardId: z.string().optional(),
				cardId: z.string().optional(),
				docId: z.string().optional(),
				limit: z.number().int().positive().max(200).optional()
			}
		},
		guard(({ boardId, cardId, docId, limit }) => {
			if ([boardId, cardId, docId].filter(Boolean).length !== 1) {
				throw new ValidationError('pass exactly one of boardId, cardId or docId');
			}
			// Feed reads are raw; access is asserted here first, exactly as the
			// REST activity routes do.
			let entries: ReturnType<typeof boardFeed>;
			if (boardId) {
				getBoard(db, actor, boardId);
				entries = boardFeed(db, boardId, limit ?? 50);
			} else if (cardId) {
				getCard(db, actor, cardId);
				entries = cardFeed(db, cardId, limit ?? 50);
			} else {
				getDoc(db, actor, docId!);
				entries = docFeed(db, docId!, limit ?? 50);
			}
			return text(
				entries
					.map(
						(e) =>
							`- ${e.createdAt.toISOString()} ${e.type} by ${e.actorId}` +
							(e.data ? ` ${JSON.stringify(e.data)}` : '')
					)
					.join('\n') || '(no activity)'
			);
		})
	);

	// --- admin (require the admin or super role; agents inherit their owner's) ---
	// Deliberately no password-reset tool: routing fresh passwords through an
	// LLM context would persist them in conversation logs. The same rule keeps
	// the whole credential/identity lifecycle off MCP: token minting, local
	// credentials, and agent creation/deactivation stay on the REST and UI
	// surfaces, where the human at the console holds the secrets an agent
	// must never see.

	server.registerTool(
		'admin_list_users',
		{ description: 'Admin: every principal with role and sign-in methods (local/OIDC/external).' },
		guard(() =>
			text(
				listUsers(db, actor)
					.map(
						(u) =>
							`- ${u.displayName} (id: ${u.id}, ${u.kind}, role: ${u.role}` +
							`${u.username ? `, username: ${u.username}` : ''}` +
							`${u.hasOidc ? ', oidc' : ''}` +
							`${u.hasExternal ? ', external' : ''})`
					)
					.join('\n')
			)
		)
	);

	server.registerTool(
		'admin_set_role',
		{
			description:
				"Admin: set a human's instance role. The superadmin cannot be modified, and super cannot be granted.",
			inputSchema: { principalId: z.string(), role: z.enum(['user', 'admin']) }
		},
		guard(({ principalId, role }) => jsonText(setRole(db, actor, { principalId, role })))
	);

	server.registerTool(
		'admin_get_settings',
		{ description: 'Admin: instance settings (local registration and invite-only toggles).' },
		guard(() => {
			assertInstanceAdmin(db, actor);
			return jsonText(getInstanceSettings(db));
		})
	);

	server.registerTool(
		'admin_update_settings',
		{
			description: 'Admin: toggle local registration / invite-only mode.',
			inputSchema: {
				registrationEnabled: z.boolean().optional(),
				inviteOnly: z.boolean().optional()
			}
		},
		guard((args) => jsonText(updateInstanceSettings(db, actor, args)))
	);

	server.registerTool(
		'admin_list_invites',
		{ description: 'Admin: registration invites and their usage (raw codes are never stored).' },
		guard(() => jsonText(listInvites(db, actor)))
	);

	server.registerTool(
		'admin_create_invite',
		{
			description:
				'Admin: create a single-use invite code, optionally expiring at an ISO 8601 timestamp. The returned code is shown exactly once.',
			inputSchema: { expiresAt: z.string().optional() }
		},
		guard(({ expiresAt }) => {
			const { raw, invite } = createInvite(db, actor, { expiresAt: parseDate(expiresAt) });
			return jsonText({ code: raw, invite });
		})
	);

	server.registerTool(
		'admin_delete_invite',
		{
			description: 'Admin: revoke an unused invite. Used invites stay; they are the audit trail.',
			inputSchema: { inviteId: z.string() }
		},
		guard(({ inviteId }) => {
			deleteInvite(db, actor, inviteId);
			return text('revoked');
		})
	);

	return server;
}
