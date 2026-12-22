import type {
	AttachmentView,
	BoardView,
	CardView,
	ColumnView,
	CommentView,
	DocView,
	FeedItemView,
	LabelView,
	LinkedDocView,
	PrincipalView,
	TokenView
} from '$lib/types';
import { attachmentUrl, avatarUrl } from '$lib/constants';
import { isImageType } from './uploads';
import type { Attachment } from './services/attachments';
import type { Column } from './services/columns';
import type { Comment } from './services/comments';
import type { Actor, Board, Card, Doc } from './services/access';
import type { FeedItem } from './services/feed';
import type { Label } from './services/labels';
import type { DocLinkRef } from './services/links';
import type { ApiToken } from './services/tokens';

/**
 * Database row → page payload.
 *
 * Two jobs. First, DROP what the client has no business receiving: a
 * `principals` row carries `email`, `oidcSubject` and `role`, and a board view
 * needs none of them; sending them anyway would publish the instance's whole
 * user directory, including OIDC subjects, into the HTML of every page.
 *
 * Second, make dates strings. SvelteKit's devalue serialises `Date` fine, but
 * having one declared shape that is identical on both sides of the boundary
 * means a component never has to ask whether it holds a Date or a string.
 */

export function principalView(principal: Actor): PrincipalView {
	return {
		id: principal.id,
		kind: principal.kind,
		displayName: principal.displayName,
		ownerId: principal.ownerId,
		disabled: principal.disabledAt !== null,
		avatarUrl: principal.avatarSha256 ? avatarUrl(principal.id, principal.avatarSha256) : null
	};
}

export function labelView(label: Label): LabelView {
	return { id: label.id, name: label.name, color: label.color };
}

export function tokenView(token: ApiToken): TokenView {
	return {
		id: token.id,
		name: token.name,
		principalId: token.principalId,
		lastUsedAt: token.lastUsedAt?.toISOString() ?? null,
		expiresAt: token.expiresAt?.toISOString() ?? null,
		revokedAt: token.revokedAt?.toISOString() ?? null
	};
}

export function boardView(board: Board): BoardView {
	return {
		id: board.id,
		name: board.name,
		description: board.description,
		icon: board.icon,
		color: board.color,
		visibility: board.visibility,
		createdBy: board.createdBy,
		updatedAt: board.updatedAt.toISOString()
	};
}

export function columnView(column: Column): ColumnView {
	return { id: column.id, boardId: column.boardId, name: column.name, pos: column.pos };
}

export function cardView(
	card: Card,
	extras: {
		labelIds: string[];
		assigneeIds: string[];
		commentCount: number;
		hasDescription: boolean;
	}
): CardView {
	return {
		id: card.id,
		title: card.title,
		boardId: card.boardId,
		columnId: card.columnId,
		pos: card.pos,
		docId: card.docId,
		visibility: card.visibility,
		dueAt: card.dueAt ? card.dueAt.toISOString() : null,
		createdBy: card.createdBy,
		createdAt: card.createdAt.toISOString(),
		updatedAt: card.updatedAt.toISOString(),
		...extras
	};
}

export function docView(doc: Doc): DocView {
	return {
		id: doc.id,
		kind: doc.kind,
		title: doc.title,
		content: doc.content,
		version: doc.version,
		visibility: doc.visibility,
		boardId: doc.boardId,
		createdBy: doc.createdBy,
		updatedBy: doc.updatedBy,
		updatedAt: doc.updatedAt.toISOString()
	};
}

export function linkedDocView(ref: DocLinkRef): LinkedDocView {
	return {
		id: ref.id,
		title: ref.title,
		visibility: ref.visibility,
		updatedAt: ref.updatedAt.toISOString()
	};
}

/**
 * `url` and `isImage` are resolved HERE, on the server, rather than left for
 * the client to assemble: the inline/download decision belongs to the same
 * allowlist the serving route uses (`uploads.ts`), and re-deriving it in a
 * component from the file extension is how the two quietly disagree.
 */
export function attachmentView(attachment: Attachment): AttachmentView {
	return {
		id: attachment.id,
		filename: attachment.filename,
		contentType: attachment.contentType,
		size: attachment.size,
		url: attachmentUrl(attachment.id),
		isImage: isImageType(attachment.contentType),
		createdBy: attachment.createdBy,
		createdAt: attachment.createdAt.toISOString()
	};
}

export function commentView(comment: Comment): CommentView {
	return {
		id: comment.id,
		authorId: comment.authorId,
		body: comment.body,
		createdAt: comment.createdAt.toISOString()
	};
}

export function feedItemView(item: FeedItem): FeedItemView {
	return {
		id: item.entry.id,
		type: item.entry.type,
		actorId: item.actor.id,
		createdAt: item.entry.createdAt.toISOString(),
		data: item.entry.data,
		subject: item.subject,
		names: item.names
	};
}

/**
 * The principals a page needs to render, keyed by id.
 *
 * Feeds, assignee lists and comment authors all resolve names the same way, so
 * pages ship one directory rather than repeating a principal per row.
 */
export function principalDirectory(principals: Actor[]): Record<string, PrincipalView> {
	const directory: Record<string, PrincipalView> = {};
	for (const principal of principals) directory[principal.id] = principalView(principal);
	return directory;
}
