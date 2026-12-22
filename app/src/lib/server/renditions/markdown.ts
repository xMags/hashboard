import { attachmentUrl, isImageContentType } from '../../constants';
import { fileSize } from '../../format';
import type { Actor, Board, Card, Doc } from '../services/access';
import type { Column } from '../services/columns';
import type { Comment } from '../services/comments';
import type { Label } from '../services/labels';

// Pure markdown renderers for the rendition layer. Every rendition opens with
// YAML frontmatter so agents can act on what they read, notably `version`,
// which round-trips into PUT /api/v1/docs/:id as baseVersion.

function yamlValue(value: unknown): string {
	if (value instanceof Date) return value.toISOString();
	if (typeof value === 'number' || typeof value === 'boolean') return String(value);
	if (Array.isArray(value)) return `[${value.map((v) => yamlValue(v)).join(', ')}]`;
	return JSON.stringify(String(value)); // JSON string quoting is valid YAML
}

function frontmatter(entries: Record<string, unknown>): string {
	const lines = Object.entries(entries)
		.filter(([, v]) => v !== undefined && v !== null)
		.map(([k, v]) => `${k}: ${yamlValue(v)}`);
	return `---\n${lines.join('\n')}\n---\n`;
}

export function renderDocMarkdown(
	doc: Doc,
	linkedCards: Array<{ id: string }> = [],
	attachments: Array<{ id: string; filename: string }> = []
): string {
	const head = frontmatter({
		id: doc.id,
		type: 'doc',
		title: doc.title,
		visibility: doc.visibility,
		board: doc.boardId,
		version: doc.version,
		// Frontmatter ONLY, never a body section: agents round-trip this body
		// wholesale into PUT /docs/:id, and a rendered backlinks section would
		// get saved into the document itself. Full .md paths: fetch one and you
		// get markdown back, no Accept headers to know about.
		linked_cards: linkedCards.length ? linkedCards.map((c) => `/cards/${c.id}.md`) : undefined,
		// Same rule, and the same reason: an "## Attachments" heading appended
		// here would be written back into the document on the agent's next save.
		// No `.md` suffix: these are bytes, not renditions.
		attachments: attachments.length ? attachments.map((a) => attachmentUrl(a.id)) : undefined,
		updated: doc.updatedAt
	});
	const title = doc.title ? `# ${doc.title}\n\n` : '';
	return `${head}\n${title}${doc.content}\n`;
}

export function renderCardMarkdown(args: {
	card: Card;
	doc: Doc;
	labels: Label[];
	assignees: Actor[];
	linkedDocs: Array<{ id: string; title: string | null }>;
	attachments: Array<{ id: string; filename: string; size: number; contentType: string }>;
	comments: Array<{ comment: Comment; author: Actor | undefined }>;
}): string {
	const { card, doc } = args;
	const head = frontmatter({
		id: card.id,
		type: 'card',
		title: card.title,
		visibility: card.visibility,
		board: card.boardId,
		column: card.columnId,
		due: card.dueAt,
		labels: args.labels.length ? args.labels.map((l) => l.name) : undefined,
		assignees: args.assignees.length ? args.assignees.map((a) => a.displayName) : undefined,
		doc: doc.id,
		version: doc.version,
		// Full .md paths, like linked_cards: fetch one and you get markdown back.
		linked_docs: args.linkedDocs.length
			? args.linkedDocs.map((d) => `/docs/${d.id}.md`)
			: undefined,
		// No `.md` here: an attachment URL serves bytes, not a rendition.
		attachments: args.attachments.length
			? args.attachments.map((a) => attachmentUrl(a.id))
			: undefined,
		updated: card.updatedAt
	});
	let out = `${head}\n# ${card.title}\n\n${doc.content}\n`;
	if (args.linkedDocs.length) {
		// Body links carry .md: a markdown reader stays in markdown.
		out += `\n## Linked documents\n\n`;
		for (const linked of args.linkedDocs) {
			out += `- [${linked.title ?? 'Untitled'}](/docs/${linked.id}.md)\n`;
		}
	}
	if (args.attachments.length) {
		// A body section is safe HERE and not in the doc rendition: this document
		// is a report an agent reads, whereas a doc's body is the buffer it edits
		// and writes back. Images are written as embeds so a markdown reader
		// renders them; everything else is a link.
		out += `\n## Attachments\n\n`;
		for (const file of args.attachments) {
			// Embedded from the CONTENT TYPE, not the filename: the type is what the
			// serving route will actually send, so this cannot promise a picture the
			// server then delivers as a download.
			const embed = isImageContentType(file.contentType) ? '!' : '';
			out += `- ${embed}[${file.filename}](${attachmentUrl(file.id)}) (${fileSize(file.size)})\n`;
		}
	}
	if (args.comments.length) {
		out += `\n## Comments\n\n`;
		for (const { comment, author } of args.comments) {
			const when = comment.createdAt.toISOString();
			out += `**${author?.displayName ?? 'unknown'}** (${when}):\n\n${comment.body}\n\n`;
		}
	}
	return out;
}

export function renderBoardMarkdown(args: {
	board: Board;
	columns: Column[];
	cards: Card[];
}): string {
	const { board } = args;
	const head = frontmatter({
		id: board.id,
		type: 'board',
		name: board.name,
		icon: board.icon,
		color: board.color,
		visibility: board.visibility,
		updated: board.updatedAt
	});
	let out = `${head}\n# ${board.name}\n`;
	if (board.description) out += `\n${board.description}\n`;
	for (const column of args.columns) {
		out += `\n## ${column.name}\n\n`;
		const cards = args.cards.filter((c) => c.columnId === column.id);
		if (cards.length === 0) {
			out += `_empty_\n`;
			continue;
		}
		for (const card of cards) {
			// Body links carry the .md suffix: whoever is reading this arrived in
			// markdown, and following a link must keep them there. Canonical ids
			// live in the frontmatter, not in the body.
			const due = card.dueAt ? ` (due ${card.dueAt.toISOString().slice(0, 10)})` : '';
			out += `- [${card.title}](/cards/${card.id}.md)${due}\n`;
		}
	}
	return out;
}
