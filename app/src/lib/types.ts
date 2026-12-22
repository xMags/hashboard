/**
 * Shapes that cross the server/client boundary.
 *
 * These are deliberately narrower than the database rows they come from. A
 * `principals` row carries `email`, `oidcSubject` and `role`; a board view has
 * no use for any of them, so they do not get serialised into the page. The
 * projection functions live in `$lib/server/views.ts`; the types live here so
 * components can import them without reaching into `$lib/server`.
 */
import type { ResolvedPathname } from '$app/types';
import type { BoardIcon } from './board-icons';
import type { DayPeriod } from './format';
import type { LabelColor } from './labels';
import type { TaskProgress } from './markdown/task-progress';

export type PrincipalView = {
	id: string;
	kind: 'human' | 'agent';
	displayName: string;
	/** The human an agent acts for. Null for humans. */
	ownerId: string | null;
	/**
	 * A deactivated agent. It still appears in the directory (its name has to
	 * keep rendering on the comments and activity it already produced), but it
	 * cannot authenticate and must not be offered for assignment.
	 */
	disabled: boolean;
	/** The picture to draw instead of initials; agents only, null for initials. */
	avatarUrl: string | null;
};

export type LabelView = {
	id: string;
	name: string;
	color: string;
};

/**
 * Sharing mode. `private`: household + assignees only (the default).
 * `link-read` / `link-write`: anyone with the canonical URL may read /
 * read+write, but the item is never listed for outsiders. `public`: listed
 * for every account holder, world-readable, still read-only outside the
 * household. Container grants cascade: board → cards → their docs.
 */
export type Visibility = 'public' | 'link-read' | 'link-write' | 'private';

export type CardView = {
	id: string;
	title: string;
	boardId: string | null;
	columnId: string | null;
	pos: string | null;
	docId: string;
	visibility: Visibility;
	dueAt: string | null;
	createdBy: string;
	createdAt: string;
	updatedAt: string;
	/** Denormalised for the board: rendering a card must not cost a round trip. */
	labelIds: string[];
	assigneeIds: string[];
	commentCount: number;
	hasDescription: boolean;
};

export type BoardView = {
	id: string;
	name: string;
	description: string | null;
	/** Null shows the name's first letter. */
	icon: BoardIcon | null;
	/** Null derives a colour from the id. */
	color: LabelColor | null;
	visibility: Visibility;
	createdBy: string;
	updatedAt: string;
};

export type ColumnView = {
	id: string;
	boardId: string;
	name: string;
	pos: string;
};

export type DocView = {
	id: string;
	kind: 'card' | 'standalone';
	title: string | null;
	content: string;
	version: number;
	visibility: Visibility | null;
	boardId: string | null;
	createdBy: string;
	updatedBy: string;
	updatedAt: string;
};

export type CommentView = {
	id: string;
	authorId: string;
	body: string;
	createdAt: string;
};

/**
 * A file attached to a card or a standalone document.
 *
 * `url` is precomputed rather than assembled in the template: the same path is
 * needed by the list, the editor's paste handler and the markdown embed it
 * writes, and three hand-built strings is three chances to write one of them
 * wrong. `isImage` likewise: whether a browser will render this inline is a
 * server decision (the disposition allowlist), not something the client should
 * re-derive from a file extension and get subtly different.
 */
export type AttachmentView = {
	id: string;
	filename: string;
	contentType: string;
	size: number;
	url: string;
	isImage: boolean;
	createdBy: string;
	createdAt: string;
};

/** A document linked to a card: a reference, never the content. */
export type LinkedDocView = {
	id: string;
	title: string | null;
	visibility: Visibility | null;
	updatedAt: string;
};

/**
 * Everything a card needs to render, at its own URL or as an overlay.
 *
 * Declared explicitly rather than inferred from the load function because it
 * also types `App.PageState`: opening a card from a board pushes this payload
 * into history state via shallow routing, and history state is not something
 * SvelteKit can infer a shape for.
 */
export type CardPageData = {
	card: CardView;
	doc: DocView;
	board: { id: string; name: string } | null;
	column: { id: string; name: string } | null;
	/** Whether the viewer may edit; mode-derived write counts, insidership not required. */
	canWrite: boolean;
	canAdminister: boolean;
	comments: CommentView[];
	feed: FeedItemView[];
	feedHasMore: boolean;
	feedLimit: number;
	labels: Record<string, LabelView>;
	principals: Record<string, PrincipalView>;
	linkedDocs: LinkedDocView[];
	attachments: AttachmentView[];
	/** Every linkable standalone doc, for the "Link a document" menu. */
	linkableDocs: Array<{ id: string; title: string }>;
	/** Null for an anonymous share-link visitor. */
	me: PrincipalView | null;
};

/** One row of an activity feed, already phrased by the server's enrichment. */
/** An API token's details; the token itself is shown once, when it is made. */
export type TokenView = {
	id: string;
	name: string;
	principalId: string;
	lastUsedAt: string | null;
	expiresAt: string | null;
	revokedAt: string | null;
};

/** What someone touched on one board; `boardId` is null for items on none. */
export type BoardWork = {
	boardId: string | null;
	cards: number;
	docs: number;
	lastAt: string;
};

/** Where one project stands, as its tile on Home shows it. */
export type ProjectSummary = {
	boardId: string;
	/** Unfinished ones, most recently changed first. */
	checklists: { id: string; title: string; progress: TaskProgress; next: string | null }[];
	/** Its newest cards and documents, only when it has no unfinished checklist. */
	latest: { type: 'card' | 'doc'; id: string; title: string }[];
	doing: number;
	todo: number;
	cardCount: number;
	docCount: number;
	changedAt: string;
};

export type FeedItemView = {
	id: string;
	type: string;
	actorId: string;
	createdAt: string;
	data: unknown;
	subject: { type: 'board' | 'card' | 'doc'; id: string; title: string } | null;
	names: Record<string, string>;
};

/** One thing that changed: a document with its edits, or a number of cards. */
export type ActivityLine = {
	id: string;
	text: string;
	href: ResolvedPathname | null;
	/** What happened to it, when the text does not already say. */
	note: string | null;
	isNew: boolean;
};

/** A stretch of work by one person on one board. */
export type ActivityBlock = {
	id: string;
	/** Null when the work is on no board, or on one the viewer may not see. */
	boardId: string | null;
	actorId: string;
	firstAt: string;
	lastAt: string;
	/** The day by the server's clock; the page corrects it for the viewer's. */
	period: DayPeriod;
	lines: ActivityLine[];
};
