import { z } from 'zod';
import {
	ChangePassword,
	CreateAgent,
	CreateBoard,
	CreateCard,
	CreateColumn,
	CreateComment,
	CreateDoc,
	CreateInvite,
	CreateLabel,
	IssueToken,
	Login,
	MoveCard,
	MoveColumn,
	PatchBoard,
	PatchCard,
	PatchColumn,
	PatchDoc,
	PatchInstanceSettings,
	PatchLabel,
	Register,
	ResetUserPassword,
	SaveDoc,
	SetupCredentials,
	SetUserRole
} from '../api-schemas';
import { buildResponseSchemas, type ResponseName } from './responses';

// The OpenAPI document is built from the same zod schemas the routes validate
// with, so request bodies cannot drift. Response bodies are typed too: every
// operation names a component from responses.ts: schemas that are pinned at
// compile time to the row/view types the services return, so a schema that
// falls behind the database breaks `npm run check`, not a consumer.

type Operation = {
	method: 'get' | 'post' | 'put' | 'patch' | 'delete';
	path: string;
	tag: string;
	/** Short sidebar title: what the endpoint does, in plain words. */
	summary: string;
	/**
	 * The rules the title leaves out (who may call it, ordering, side
	 * effects). Opens the endpoint's description in the OpenAPI document and
	 * follows the title in /llms.txt, so agents keep the one-line form.
	 */
	note?: string;
	description?: string;
	body?: z.ZodType;
	/**
	 * A raw binary body instead of a JSON one. Its own field rather than a faked
	 * zod schema: zod describes parsed JSON, and pretending a stream of bytes is
	 * a string would document a request nobody can send.
	 */
	upload?: boolean;
	query?: Array<{ name: string; description: string }>;
	/**
	 * The success body: a component name from responses.ts, `{ array: name }`
	 * for a list of it, or null for the one endpoint whose body is not worth a
	 * schema (the OpenAPI document itself). Required on purpose: a new
	 * endpoint cannot be registered without saying what it returns.
	 */
	response: ResponseName | { array: ResponseName } | null;
	success?: { status: string; description: string };
	conflict?: string;
	open?: boolean;
};

export const operations: Operation[] = [
	// auth (local accounts; OIDC lives at /auth/* as browser redirects)
	{
		method: 'post',
		path: '/api/v1/auth/register',
		tag: 'auth',
		summary: 'Register with a username and password',
		description:
			'Open only while instance settings allow it; invite-only mode requires inviteCode. On a fresh instance with zero humans, the first registration always succeeds and becomes the superadmin. Sets the hb_session cookie. Rate-limited.',
		body: Register,
		response: 'Principal',
		success: { status: '201', description: 'The created principal (session cookie set)' },
		open: true
	},
	{
		method: 'post',
		path: '/api/v1/auth/login',
		tag: 'auth',
		summary: 'Sign in with a username and password',
		description:
			'Sets the hb_session cookie. Failures are a generic 403; whether the username exists is not disclosed. Rate-limited per username+IP.',
		body: Login,
		response: 'Principal',
		success: { status: '200', description: 'The authenticated principal (session cookie set)' },
		open: true
	},
	{
		method: 'post',
		path: '/api/v1/auth/logout',
		tag: 'auth',
		summary: 'Sign out',
		note: 'Revokes the session behind the hb_session cookie.',
		response: 'Ok'
	},

	// identity
	{
		method: 'get',
		path: '/api/v1/health',
		tag: 'meta',
		summary: 'Check that the service is up',
		response: 'Health',
		open: true
	},
	{
		method: 'get',
		path: '/api/v1/me',
		tag: 'identity',
		summary: 'Get the signed-in account',
		response: 'Principal'
	},
	{
		method: 'post',
		path: '/api/v1/me/password',
		tag: 'identity',
		summary: 'Change your password',
		note: 'Revokes every session and re-issues the current one.',
		body: ChangePassword,
		response: 'Ok'
	},
	{
		method: 'post',
		path: '/api/v1/me/credentials',
		tag: 'identity',
		summary: 'Add a password sign-in',
		note: 'Sets up a local username and password on your account, for example alongside OIDC.',
		body: SetupCredentials,
		response: 'Ok',
		success: { status: '201', description: 'Credentials created' }
	},
	{
		method: 'delete',
		path: '/api/v1/me/credentials',
		tag: 'identity',
		summary: 'Remove your password sign-in',
		note: 'Refused unless an OIDC identity remains.',
		response: 'Ok'
	},
	{
		method: 'delete',
		path: '/api/v1/me/oidc',
		tag: 'identity',
		summary: 'Unlink your OIDC identity',
		note: 'Refused unless local credentials remain.',
		response: 'Principal'
	},
	{
		method: 'get',
		path: '/api/v1/principals',
		tag: 'identity',
		summary: 'List people and agents',
		note: 'The workspace directory: every human and agent.',
		response: { array: 'PrincipalSummary' }
	},
	{
		method: 'post',
		path: '/api/v1/agents',
		tag: 'identity',
		summary: 'Create an agent',
		note: 'The agent is owned by your household.',
		body: CreateAgent,
		response: 'Principal',
		success: { status: '201', description: 'The created agent principal' }
	},
	{
		method: 'post',
		path: '/api/v1/agents/{id}/disable',
		tag: 'identity',
		summary: 'Deactivate an agent',
		note: 'Its tokens stop working and it leaves every card.',
		response: 'Principal',
		success: { status: '200', description: 'The deactivated agent principal' }
	},
	{
		method: 'post',
		path: '/api/v1/agents/{id}/enable',
		tag: 'identity',
		summary: 'Reactivate an agent',
		note: 'Its previous card assignments do not return.',
		response: 'Principal',
		success: { status: '200', description: 'The reactivated agent principal' }
	},
	{
		method: 'put',
		path: '/api/v1/agents/{id}/avatar',
		tag: 'identity',
		summary: "Set an agent's picture",
		note: "Your household's agents only. Replaces any picture it had.",
		description:
			'The raw image as the request body, with a binary content type such as application/octet-stream (form content types are rejected before routing; see the attachment upload). PNG, JPEG, WebP or GIF, up to 512 KB; the format is read from the bytes, so no filename is needed. The picture is served at the avatarUrl in the principal directory, open to anyone who can see the name.',
		upload: true,
		response: 'Principal',
		success: { status: '200', description: 'The agent principal with its new picture' }
	},
	{
		method: 'delete',
		path: '/api/v1/agents/{id}/avatar',
		tag: 'identity',
		summary: "Remove an agent's picture",
		note: 'It is drawn with its initials again.',
		response: 'Principal',
		success: { status: '200', description: 'The agent principal without a picture' }
	},
	{
		method: 'get',
		path: '/api/v1/tokens',
		tag: 'identity',
		summary: 'List API tokens',
		note: "Your household's tokens, hashes only.",
		response: { array: 'ApiToken' }
	},
	{
		method: 'post',
		path: '/api/v1/tokens',
		tag: 'identity',
		summary: 'Issue an API token',
		note: 'For yourself or an agent you own.',
		description: 'The raw token appears in this response exactly once and is never stored.',
		body: IssueToken,
		response: 'TokenIssued',
		success: { status: '201', description: '{ raw, token }: save raw immediately' }
	},
	{
		method: 'delete',
		path: '/api/v1/tokens/{id}',
		tag: 'identity',
		summary: 'Revoke an API token',
		note: 'Any token in your household.',
		response: 'Ok'
	},

	// boards
	{
		method: 'get',
		path: '/api/v1/boards',
		tag: 'boards',
		summary: 'List boards visible to you',
		query: [{ name: 'archived', description: 'true → archived boards instead of live ones' }],
		response: { array: 'Board' }
	},
	{
		method: 'post',
		path: '/api/v1/boards',
		tag: 'boards',
		summary: 'Create a board',
		body: CreateBoard,
		response: 'Board',
		success: { status: '201', description: 'The created board' }
	},
	{
		method: 'get',
		path: '/api/v1/boards/{id}',
		tag: 'boards',
		summary: 'Get a board',
		note: 'Composite view: { board, columns, cards }.',
		description:
			'Columns ordered by position; cards filtered to what you can see. The same payload is served at /boards/{id} with Accept: application/json.',
		response: 'BoardView'
	},
	{
		method: 'patch',
		path: '/api/v1/boards/{id}',
		tag: 'boards',
		summary: 'Update a board',
		note: 'Visibility changes are creator-only.',
		body: PatchBoard,
		response: 'Board'
	},
	{
		method: 'post',
		path: '/api/v1/boards/{id}/archive',
		tag: 'boards',
		summary: 'Archive a board',
		note: 'Creator-only.',
		response: 'Board'
	},
	{
		method: 'post',
		path: '/api/v1/boards/{id}/unarchive',
		tag: 'boards',
		summary: 'Unarchive a board',
		note: 'Creator-only.',
		response: 'Board'
	},
	{
		method: 'get',
		path: '/api/v1/boards/{id}/archived',
		tag: 'boards',
		summary: "List a board's archive",
		note: 'The { columns, cards } that were archived, for restoring.',
		response: 'BoardArchive'
	},
	{
		method: 'get',
		path: '/api/v1/boards/{id}/columns',
		tag: 'columns',
		summary: "List a board's columns",
		note: 'In board order.',
		response: { array: 'Column' }
	},
	{
		method: 'post',
		path: '/api/v1/boards/{id}/columns',
		tag: 'columns',
		summary: 'Add a column',
		note: 'Appended at the end of the board.',
		body: CreateColumn,
		response: 'Column',
		success: { status: '201', description: 'The created column' }
	},
	{
		method: 'get',
		path: '/api/v1/boards/{id}/cards',
		tag: 'cards',
		summary: "List a board's cards",
		note: 'The cards you can see, ordered by position.',
		response: { array: 'Card' }
	},
	{
		method: 'get',
		path: '/api/v1/boards/{id}/activity',
		tag: 'activity',
		summary: 'List board activity',
		note: 'Newest first.',
		query: [{ name: 'limit', description: 'Max events (default 50)' }],
		response: { array: 'ActivityEvent' }
	},

	// columns
	{
		method: 'patch',
		path: '/api/v1/columns/{id}',
		tag: 'columns',
		summary: 'Rename a column',
		body: PatchColumn,
		response: 'Column'
	},
	{
		method: 'post',
		path: '/api/v1/columns/{id}/move',
		tag: 'columns',
		summary: 'Move a column',
		note: 'Places it between its prevId and nextId neighbours.',
		body: MoveColumn,
		response: 'Column'
	},
	{
		method: 'post',
		path: '/api/v1/columns/{id}/archive',
		tag: 'columns',
		summary: 'Archive a column',
		note: 'Board-creator-only.',
		response: 'Column'
	},
	{
		method: 'post',
		path: '/api/v1/columns/{id}/unarchive',
		tag: 'columns',
		summary: 'Unarchive a column',
		note: 'Board-creator-only.',
		response: 'Column'
	},

	// cards
	{
		method: 'post',
		path: '/api/v1/cards',
		tag: 'cards',
		summary: 'Create a card',
		note: 'Loose (inbox) without columnId; content is the full-markdown description.',
		body: CreateCard,
		response: 'Card',
		success: {
			status: '201',
			description: 'The created card (docId references its description doc)'
		}
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}',
		tag: 'cards',
		summary: 'Get a card',
		note: 'Composite view: { card, doc, assignees, labelIds, linkedDocs, attachments }.',
		response: 'CardView'
	},
	{
		method: 'patch',
		path: '/api/v1/cards/{id}',
		tag: 'cards',
		summary: 'Update a card',
		note: 'Visibility changes are creator-only.',
		body: PatchCard,
		response: 'Card'
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/move',
		tag: 'cards',
		summary: 'Move a card',
		note: 'Places it in a column between prevId and nextId; omit both to append.',
		body: MoveCard,
		response: 'Card'
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/detach',
		tag: 'cards',
		summary: 'Take a card off its board',
		note: 'It becomes a loose (inbox) card.',
		response: 'Card'
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/archive',
		tag: 'cards',
		summary: 'Archive a card',
		note: 'Creator-only.',
		response: 'Card'
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/unarchive',
		tag: 'cards',
		summary: 'Unarchive a card',
		note: 'Creator-only.',
		response: 'Card'
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}/assignees',
		tag: 'cards',
		summary: "List a card's assignees",
		note: 'Returns principal ids.',
		response: 'PrincipalIds'
	},
	{
		method: 'put',
		path: '/api/v1/cards/{id}/assignees/{principalId}',
		tag: 'cards',
		summary: 'Assign someone to a card',
		note: 'Creator and assignees only. Assignment shares the card durably: it survives visibility changes.',
		response: 'Ok'
	},
	{
		method: 'delete',
		path: '/api/v1/cards/{id}/assignees/{principalId}',
		tag: 'cards',
		summary: 'Unassign someone from a card',
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}/links',
		tag: 'cards',
		summary: "List a card's linked documents",
		note: 'Id, title and visibility; never content.',
		response: { array: 'LinkedDoc' }
	},
	{
		method: 'put',
		path: '/api/v1/cards/{id}/links/{docId}',
		tag: 'cards',
		summary: 'Link a document to a card',
		note: 'Standalone documents only. Idempotent; requires seeing both.',
		response: 'Ok'
	},
	{
		method: 'delete',
		path: '/api/v1/cards/{id}/links/{docId}',
		tag: 'cards',
		summary: 'Unlink a document from a card',
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}/attachments',
		tag: 'attachments',
		summary: "List a card's files",
		note: 'Oldest first.',
		response: { array: 'Attachment' }
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/attachments',
		tag: 'attachments',
		summary: 'Attach a file to a card',
		description:
			'The raw file as the request body, named by ?filename=. Send a binary content type: SvelteKit rejects cross-site form submissions before routing, and it treats multipart/form-data, x-www-form-urlencoded and text/plain as forms. curl: --data-binary @report.pdf -H "Content-Type: application/octet-stream" ".../attachments?filename=report.pdf". Uploading needs write on the card. The stored content type is decided server-side from the extension; the declared one is ignored. Fetch the bytes at /attachments/{id}; embed them in any markdown document as ![alt](/attachments/{id}).',
		upload: true,
		query: [{ name: 'filename', description: 'Required. Its extension decides the content type.' }],
		response: 'Attachment',
		success: { status: '201', description: 'The created attachment record' }
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}/attachments',
		tag: 'attachments',
		summary: "List a document's files",
		note: 'Standalone documents only; oldest first.',
		response: { array: 'Attachment' }
	},
	{
		method: 'post',
		path: '/api/v1/docs/{id}/attachments',
		tag: 'attachments',
		summary: 'Attach a file to a document',
		note: 'Standalone documents only.',
		description:
			"The raw file as the request body, named by ?filename=, with a binary content type (see the card endpoint). Standalone documents only: a card description's files belong to the card, so attach to the card instead (400 otherwise).",
		upload: true,
		query: [{ name: 'filename', description: 'Required. Its extension decides the content type.' }],
		response: 'Attachment',
		success: { status: '201', description: 'The created attachment record' }
	},
	{
		method: 'delete',
		path: '/api/v1/attachments/{id}',
		tag: 'attachments',
		summary: 'Remove a file',
		note: "Allowed for the uploader's household, or the subject's creator (moderation).",
		response: 'Ok'
	},
	{
		method: 'put',
		path: '/api/v1/cards/{id}/labels/{labelId}',
		tag: 'labels',
		summary: 'Attach a label to a card',
		response: 'Ok'
	},
	{
		method: 'delete',
		path: '/api/v1/cards/{id}/labels/{labelId}',
		tag: 'labels',
		summary: 'Detach a label from a card',
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}/comments',
		tag: 'comments',
		summary: "List a card's comments",
		note: 'Oldest first.',
		response: { array: 'Comment' }
	},
	{
		method: 'post',
		path: '/api/v1/cards/{id}/comments',
		tag: 'comments',
		summary: 'Comment on a card',
		body: CreateComment,
		response: 'Comment',
		success: { status: '201', description: 'The created comment' }
	},
	{
		method: 'get',
		path: '/api/v1/cards/{id}/activity',
		tag: 'activity',
		summary: 'List card activity',
		note: 'Newest first.',
		query: [{ name: 'limit', description: 'Max events (default 50)' }],
		response: { array: 'ActivityEvent' }
	},
	{
		method: 'get',
		path: '/api/v1/inbox',
		tag: 'cards',
		summary: 'List your inbox',
		note: "Your household's loose cards: created by or assigned to you or your agents.",
		query: [{ name: 'archived', description: 'true → archived loose cards instead' }],
		response: { array: 'Card' }
	},

	// docs
	{
		method: 'get',
		path: '/api/v1/docs',
		tag: 'docs',
		summary: 'List documents',
		note: 'Standalone documents visible to you.',
		query: [{ name: 'boardId', description: 'Filter to documents filed under one board' }],
		response: { array: 'Doc' }
	},
	{
		method: 'post',
		path: '/api/v1/docs',
		tag: 'docs',
		summary: 'Create a document',
		note: 'A standalone markdown document.',
		body: CreateDoc,
		response: 'Doc',
		success: { status: '201', description: 'The created doc (version 0)' }
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}',
		tag: 'docs',
		summary: 'Get a document',
		response: 'Doc'
	},
	{
		method: 'put',
		path: '/api/v1/docs/{id}',
		tag: 'docs',
		summary: 'Save a document',
		note: 'Card descriptions included, with optimistic concurrency.',
		description:
			'baseVersion must equal the version you read. Same-content saves are no-ops. Card description docs are addressed by the docId on the card.',
		body: SaveDoc,
		response: 'Doc',
		conflict:
			'Someone saved first; the body carries currentVersion; re-read, merge, retry with the new baseVersion.'
	},
	{
		method: 'patch',
		path: '/api/v1/docs/{id}',
		tag: 'docs',
		summary: "Change a document's visibility",
		note: 'Standalone documents only; creator-only.',
		description:
			"Card description docs have no visibility of their own; they inherit the card's; PATCH them and you get a 400.",
		body: PatchDoc,
		response: 'Doc'
	},
	{
		method: 'delete',
		path: '/api/v1/docs/{id}',
		tag: 'docs',
		summary: 'Delete a document',
		note: 'Standalone documents only; creator-only. Card descriptions cannot be deleted directly.',
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}/backlinks',
		tag: 'docs',
		summary: 'List cards linking to a document',
		note: 'Only the cards you can see.',
		response: { array: 'CardLink' }
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}/revisions',
		tag: 'docs',
		summary: "List a document's history",
		note: 'Content snapshots, newest first.',
		response: { array: 'DocRevision' }
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}/comments',
		tag: 'comments',
		summary: "List a document's comments",
		note: 'Oldest first.',
		response: { array: 'Comment' }
	},
	{
		method: 'post',
		path: '/api/v1/docs/{id}/comments',
		tag: 'comments',
		summary: 'Comment on a document',
		body: CreateComment,
		response: 'Comment',
		success: { status: '201', description: 'The created comment' }
	},
	{
		method: 'get',
		path: '/api/v1/docs/{id}/activity',
		tag: 'activity',
		summary: 'List document activity',
		note: 'Newest first.',
		query: [{ name: 'limit', description: 'Max events (default 50)' }],
		response: { array: 'ActivityEvent' }
	},

	// comments & labels
	{
		method: 'delete',
		path: '/api/v1/comments/{id}',
		tag: 'comments',
		summary: 'Delete a comment',
		note: "Allowed for the author's household, or the subject's creator (moderation).",
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/labels',
		tag: 'labels',
		summary: 'List labels',
		note: 'The instance-wide label palette.',
		response: { array: 'Label' }
	},
	{
		method: 'post',
		path: '/api/v1/labels',
		tag: 'labels',
		summary: 'Create a label',
		note: 'Names are unique across the instance.',
		body: CreateLabel,
		response: 'Label',
		success: { status: '201', description: 'The created label' },
		conflict: 'A label with that name already exists.'
	},
	{
		method: 'patch',
		path: '/api/v1/labels/{id}',
		tag: 'labels',
		summary: 'Update a label',
		body: PatchLabel,
		response: 'Label',
		conflict: 'The new name is already taken.'
	},
	{
		method: 'delete',
		path: '/api/v1/labels/{id}',
		tag: 'labels',
		summary: 'Delete a label',
		response: 'Ok'
	},

	// admin (instance administration; requires the admin or super role)
	{
		method: 'get',
		path: '/api/v1/admin/users',
		tag: 'admin',
		summary: 'List users',
		note: 'Every principal with its sign-in methods and role.',
		response: { array: 'AdminUser' }
	},
	{
		method: 'patch',
		path: '/api/v1/admin/users/{id}',
		tag: 'admin',
		summary: "Change a user's role",
		note: 'user or admin; the superadmin cannot be modified.',
		body: SetUserRole,
		response: 'Principal'
	},
	{
		method: 'post',
		path: '/api/v1/admin/users/{id}/reset-password',
		tag: 'admin',
		summary: "Reset a user's password",
		note: 'Their local password; revokes their sessions.',
		body: ResetUserPassword,
		response: 'Ok'
	},
	{
		method: 'get',
		path: '/api/v1/admin/settings',
		tag: 'admin',
		summary: 'Get instance settings',
		note: 'The registration toggles.',
		response: 'InstanceSettings'
	},
	{
		method: 'patch',
		path: '/api/v1/admin/settings',
		tag: 'admin',
		summary: 'Update instance settings',
		note: 'Toggles local registration and invite-only mode.',
		body: PatchInstanceSettings,
		response: 'InstanceSettings'
	},
	{
		method: 'get',
		path: '/api/v1/admin/invites',
		tag: 'admin',
		summary: 'List invites',
		note: 'Hashes and usage; never raw codes.',
		response: { array: 'Invite' }
	},
	{
		method: 'post',
		path: '/api/v1/admin/invites',
		tag: 'admin',
		summary: 'Create an invite',
		note: 'A single-use code.',
		description: 'The raw code appears in this response exactly once and is never stored.',
		body: CreateInvite,
		response: 'InviteCreated',
		success: { status: '201', description: '{ code, invite }: save code immediately' }
	},
	{
		method: 'delete',
		path: '/api/v1/admin/invites/{id}',
		tag: 'admin',
		summary: 'Revoke an unused invite',
		response: 'Ok'
	},

	// search
	{
		method: 'get',
		path: '/api/v1/search',
		tag: 'search',
		summary: 'Search',
		note: 'Boards, cards and documents, by the words in them.',
		description:
			'Case-insensitive match over board names/descriptions, card titles, and document titles/content (card descriptions surface as their card). Every word of the query has to appear, in any order. Each group lists title matches first (`inTitle`), then the most recently changed, 20 at most; `total` counts every match. Results are visibility-filtered; queries under 2 characters return empty groups.',
		query: [{ name: 'q', description: 'The query string (min 2 characters)' }],
		response: 'SearchResults'
	},

	// meta
	{
		method: 'get',
		path: '/api/v1/openapi.json',
		tag: 'meta',
		summary: 'Get the OpenAPI document',
		response: null,
		open: true
	}
];

const DESCRIPTION = `hashboard is a board and document workspace that people and AI agents share.

**Authentication**: send an API token as \`Authorization: Bearer hb_…\`, or use a browser session. A few endpoints need neither: the health check, this document, password sign-in and registration, and anything shared by link (below). People sign in from the browser with single sign-on (OIDC), a username and password, or a sign-in add-on, whichever this instance has turned on; \`POST /api/v1/auth/login\` is the password method. Agents use API tokens issued through \`POST /api/v1/tokens\`. An agent's actions are recorded under its own name, and it can see what its owner can see. The Administration section needs the admin or super role.

**Sharing**: boards, cards and standalone documents each have a \`visibility\`: \`private\` (the default: the creator, their agents, and anyone assigned to the card), \`link-read\` / \`link-write\` (anyone with the URL can read, or read and edit, but the item is never listed for anyone else), and \`public\` (listed for every account and readable by anyone; only the creator's side can edit). An item's URL is its share link. Sharing flows downward: a board's visibility reaches its cards, and a card's reaches its description and linked documents. Requests made without an account are recorded as Guest. Only the creator can change visibility, archive or delete.

**Markdown**: every board, card and document URL (\`/boards/{id}\`, \`/cards/{id}\`, \`/docs/{id}\`) also answers in markdown: add \`.md\` to the URL, or send \`Accept: text/markdown\`. The YAML frontmatter carries the ids and the document \`version\` to send back as \`baseVersion\` with \`PUT /api/v1/docs/{id}\`. \`Accept: application/json\` on those URLs returns the same data as this API.

**MCP**: these endpoints are also Model Context Protocol tools at \`POST /mcp\` (stateless streamable HTTP, same token). The exception is tokens, passwords and agent management, which stay REST-only so new secrets never pass through an LLM's context.

**Errors**: \`404\` when something doesn't exist or you can't see it (the API never confirms which), \`403\` when you can see it but can't do that (editing needs write access; visibility, archiving and deleting are creator-only), \`409\` for conflicts (document saves include \`currentVersion\`), \`400\` for invalid input, and \`429\` when rate-limited (sign-in, registration, anonymous uploads).`;

function pathParams(path: string): string[] {
	return [...path.matchAll(/\{([^}]+)\}/g)].map((m) => m[1]);
}

function responseSchema(response: ResponseName | { array: ResponseName }): unknown {
	if (typeof response === 'string') return { $ref: `#/components/schemas/${response}` };
	return { type: 'array', items: { $ref: `#/components/schemas/${response.array}` } };
}

function buildPaths(): Record<string, Record<string, unknown>> {
	const paths: Record<string, Record<string, unknown>> = {};
	for (const op of operations) {
		const parameters = [
			...pathParams(op.path).map((name) => ({
				name,
				in: 'path',
				required: true,
				schema: { type: 'string' }
			})),
			...(op.query ?? []).map((q) => ({
				name: q.name,
				in: 'query',
				required: false,
				description: q.description,
				schema: { type: 'string' }
			}))
		];
		const success = op.success ?? { status: '200', description: 'OK' };
		const responses: Record<string, unknown> = {
			[success.status]: {
				description: success.description,
				...(op.response !== null
					? { content: { 'application/json': { schema: responseSchema(op.response) } } }
					: {})
			},
			'4XX': { $ref: '#/components/responses/Error' }
		};
		if (op.conflict) {
			responses['409'] = {
				description: op.conflict,
				content: { 'application/json': { schema: { $ref: '#/components/schemas/Conflict' } } }
			};
		}
		paths[op.path] ??= {};
		paths[op.path][op.method] = {
			tags: [op.tag],
			summary: op.summary,
			...(op.note || op.description
				? { description: [op.note, op.description].filter(Boolean).join('\n\n') }
				: {}),
			...(parameters.length ? { parameters } : {}),
			...(op.body
				? {
						requestBody: {
							required: true,
							content: { 'application/json': { schema: z.toJSONSchema(op.body) } }
						}
					}
				: {}),
			...(op.upload
				? {
						requestBody: {
							required: true,
							content: {
								'application/octet-stream': { schema: { type: 'string', format: 'binary' } }
							}
						}
					}
				: {}),
			responses,
			...(op.open ? { security: [] } : {})
		};
	}
	return paths;
}

export const openApiSpec = {
	openapi: '3.1.0',
	info: {
		title: 'hashboard API',
		version: '1.0.0',
		description: DESCRIPTION
	},
	servers: [{ url: '/' }],
	security: [{ bearerAuth: [] }],
	tags: [
		{ name: 'boards', 'x-displayName': 'Boards' },
		{ name: 'columns', 'x-displayName': 'Columns' },
		{ name: 'cards', 'x-displayName': 'Cards' },
		{ name: 'docs', 'x-displayName': 'Documents' },
		{ name: 'comments', 'x-displayName': 'Comments' },
		{ name: 'attachments', 'x-displayName': 'Files' },
		{ name: 'labels', 'x-displayName': 'Labels' },
		{ name: 'activity', 'x-displayName': 'Activity' },
		{ name: 'search', 'x-displayName': 'Search' },
		{ name: 'auth', 'x-displayName': 'Sign-in' },
		{ name: 'identity', 'x-displayName': 'Accounts, agents and tokens' },
		{ name: 'admin', 'x-displayName': 'Administration' },
		{ name: 'meta', 'x-displayName': 'Service' }
	],
	paths: buildPaths(),
	components: {
		securitySchemes: {
			bearerAuth: {
				type: 'http',
				scheme: 'bearer',
				description: 'API token from POST /api/v1/tokens (hb_… for agents)'
			}
		},
		schemas: buildResponseSchemas(),
		responses: {
			Error: {
				description:
					'Error (400 validation, 401 unauthenticated, 403 forbidden, 404 missing or invisible, 429 rate-limited)',
				content: { 'application/json': { schema: { $ref: '#/components/schemas/Error' } } }
			}
		}
	}
};

/** /llms.txt: generated from the same registry so it can't drift. */
export function renderLlmsTxt(): string {
	const byTag = new Map<string, Operation[]>();
	for (const op of operations) {
		if (!byTag.has(op.tag)) byTag.set(op.tag, []);
		byTag.get(op.tag)!.push(op);
	}
	let out = `# hashboard

> Self-hosted, agent-native kanban board + markdown document workspace. Cards carry full-markdown descriptions; standalone documents live alongside boards; AI agents are first-class principals with their own attributed identity.

## Authentication

All endpoints (except /api/v1/health, /api/v1/openapi.json, /api/docs, this file, and the local POST /api/v1/auth/login + /api/v1/auth/register pair) require \`Authorization: Bearer <token>\` or a session cookie. Tokens are issued via POST /api/v1/tokens. Agent tokens act as the agent, with visibility inherited from the owning human. Humans sign in from the browser with OIDC SSO, a local username/password or a sign-in add-on, whichever the instance enables; instance administration (users, registration/invite settings) needs the admin or super role.

## Sharing

Boards, cards and standalone documents carry a \`visibility\` mode: \`private\` (default: creator household + card assignees), \`link-read\` / \`link-write\` (anyone with the canonical URL may read / read+write; never listed for outsiders), \`public\` (listed for every account, world-readable, read-only outside the household). The canonical URL is the share link; link-shared resources (and their \`.md\` renditions) answer without authentication; anonymous edits are attributed to the synthetic Guest principal. Grants cascade downward: board → its cards → their description and linked docs. Visibility flips, archival and deletion stay creator-only.

## Reading anything as markdown

Append \`.md\` to any resource URL to get a markdown rendition with YAML frontmatter:

- /boards/{id}.md: the board: columns and card links
- /cards/{id}.md: the card: metadata, description, comments; frontmatter carries the doc id and version
- /docs/{id}.md: the document

The frontmatter \`version\` round-trips into PUT /api/v1/docs/{id} as \`baseVersion\` (409 with currentVersion on conflict). \`Accept: text/markdown\` and \`Accept: application/json\` work on the same URLs.

## Attachments

Files attach to a card or a standalone document: \`POST .../attachments?filename=NAME\` with the raw bytes as the body and a BINARY content type: SvelteKit refuses cross-site form submissions before routing, and counts multipart/form-data, x-www-form-urlencoded and text/plain as forms, so a \`curl -F\` upload is rejected with a 403 that never reaches the app. Use \`--data-binary @file -H "Content-Type: application/octet-stream"\`. A card description's files belong to the card itself, so attach there. The bytes are served from GET /attachments/{id} (no filename in the path, since a trailing \`.md\` would be read as a markdown rendition), and that URL embeds directly in any document as \`![alt](/attachments/{id})\`. Attachments have no visibility of their own: reading one needs read on its subject, uploading needs write, removing needs to be the uploader or the subject's creator. The content type is decided server-side from the file extension; anything unrecognised is served as an opaque download.

## MCP

POST /mcp is a stateless Model Context Protocol server (streamable HTTP, JSON responses) exposing these operations as tools: everything except the credential and identity lifecycle (tokens, passwords, agent management), which is REST-only so fresh secrets never transit an LLM context. Same bearer token.

## REST API

Full spec: /api/v1/openapi.json; interactive reference: /api/docs
`;
	for (const [tag, ops] of byTag) {
		out += `\n### ${tag}\n\n`;
		for (const op of ops) {
			out += `- ${op.method.toUpperCase()} ${op.path}: ${op.summary}${op.note ? `. ${op.note}` : ''}\n`;
		}
	}
	return out;
}
