import { z } from 'zod';
import type { PrincipalView } from '$lib/types';
import { BoardColor, BoardIcon, Visibility } from '../api-schemas';
import type { activity } from '../db/schema';
import type { Actor, Board as BoardRow, Card as CardRow, Doc as DocRow } from '../services/access';
import type { AdminUserView } from '../services/admin';
import type { Attachment as AttachmentRow } from '../services/attachments';
import type { Column as ColumnRow } from '../services/columns';
import type { Comment as CommentRow } from '../services/comments';
import type { DocRevision as DocRevisionRow } from '../services/docs';
import type { Invite as InviteRow } from '../services/invites';
import type { Label as LabelRow } from '../services/labels';
import type { CardLinkRef, DocLinkRef } from '../services/links';
import type { SearchResults as SearchResultsShape } from '../services/search';
import type { InstanceSettings as InstanceSettingsRow } from '../services/settings';
import type { ApiToken as ApiTokenRow } from '../services/tokens';

// Response-body schemas for the OpenAPI document, one component per shape the
// REST routes actually return. Hand-written zod would be drift surface, so
// every schema is PINNED to the row/view type the service layer returns:
// `pinned<Row>()(schema)` fails to compile unless the schema's inferred output
// is exactly the JSON serialisation of that type. Add a column to a table and
// `npm run check` breaks here until the schema learns it; remove one and the
// ghost field breaks it too. The pin is the whole point of this module; do
// not "fix" a compile error here by widening a schema; mirror the row.

type ActivityRow = typeof activity.$inferSelect;

/**
 * What `JSON.stringify` does to a service return value: `Date` becomes the ISO
 * string `toJSON` produces; everything else keeps its shape. Routes return
 * rows straight from drizzle (`timestamp_ms` columns are `Date` objects), so
 * this is the exact transform between the service types and the wire.
 */
type Serialized<T> = T extends Date
	? string
	: T extends (infer U)[]
		? Serialized<U>[]
		: T extends object
			? { [K in keyof T]: Serialized<T[K]> }
			: T;

type Exact<A, B> = [A] extends [B] ? ([B] extends [A] ? true : false) : false;

/**
 * `pinned<Row>()(schema)` compiles only if `z.output<schema>` is exactly
 * `Serialized<Row>`. A mismatch surfaces as "argument not assignable to
 * parameter of type 'never'" on the schema literal: some field is missing,
 * extra, or has drifted in type/nullability relative to the pinned row.
 */
const pinned =
	<Row>() =>
	<S extends z.ZodType>(
		schema: S & (Exact<z.output<S>, Serialized<Row>> extends true ? unknown : never)
	): S =>
		schema;

const isoDate = z.iso.datetime();

export const Principal = pinned<Actor>()(
	z.object({
		id: z.string(),
		kind: z.enum(['human', 'agent']),
		displayName: z.string(),
		email: z.string().nullable(),
		oidcSubject: z.string().nullable(),
		externalUserId: z.string().nullable(),
		externalUsername: z.string().nullable(),
		ownerId: z.string().nullable(),
		role: z.enum(['user', 'admin', 'super']),
		disabledAt: isoDate.nullable(),
		avatarSha256: z.string().nullable(),
		avatarType: z.string().nullable(),
		createdAt: isoDate
	})
);

/** The trimmed directory entry: never email/oidcSubject/role (see views.ts). */
export const PrincipalSummary = pinned<PrincipalView>()(
	z.object({
		id: z.string(),
		kind: z.enum(['human', 'agent']),
		displayName: z.string(),
		ownerId: z.string().nullable(),
		disabled: z.boolean(),
		avatarUrl: z.string().nullable()
	})
);

export const AdminUser = pinned<AdminUserView>()(
	Principal.extend({
		username: z.string().nullable(),
		hasLocalLogin: z.boolean(),
		hasOidc: z.boolean(),
		hasExternal: z.boolean()
	})
);

export const Board = pinned<BoardRow>()(
	z.object({
		id: z.string(),
		name: z.string(),
		description: z.string().nullable(),
		icon: BoardIcon.nullable(),
		color: BoardColor.nullable(),
		visibility: Visibility,
		createdBy: z.string(),
		createdAt: isoDate,
		updatedAt: isoDate,
		archivedAt: isoDate.nullable()
	})
);

export const Column = pinned<ColumnRow>()(
	z.object({
		id: z.string(),
		boardId: z.string(),
		name: z.string(),
		pos: z.string(),
		createdAt: isoDate,
		archivedAt: isoDate.nullable()
	})
);

export const Card = pinned<CardRow>()(
	z.object({
		id: z.string(),
		boardId: z.string().nullable(),
		columnId: z.string().nullable(),
		pos: z.string().nullable(),
		docId: z.string(),
		title: z.string(),
		visibility: Visibility,
		dueAt: isoDate.nullable(),
		createdBy: z.string(),
		createdAt: isoDate,
		updatedAt: isoDate,
		archivedAt: isoDate.nullable()
	})
);

export const Doc = pinned<DocRow>()(
	z.object({
		id: z.string(),
		kind: z.enum(['card', 'standalone']),
		boardId: z.string().nullable(),
		title: z.string().nullable(),
		content: z.string(),
		version: z.number().int(),
		visibility: Visibility.nullable(),
		createdBy: z.string(),
		updatedBy: z.string(),
		createdAt: isoDate,
		updatedAt: isoDate
	})
);

export const DocRevision = pinned<DocRevisionRow>()(
	z.object({
		id: z.string(),
		docId: z.string(),
		version: z.number().int(),
		content: z.string(),
		authorId: z.string(),
		createdAt: isoDate
	})
);

export const Comment = pinned<CommentRow>()(
	z.object({
		id: z.string(),
		cardId: z.string().nullable(),
		docId: z.string().nullable(),
		authorId: z.string(),
		body: z.string(),
		createdAt: isoDate,
		updatedAt: isoDate
	})
);

export const Label = pinned<LabelRow>()(
	z.object({ id: z.string(), name: z.string(), color: z.string(), createdAt: isoDate })
);

export const Attachment = pinned<AttachmentRow>()(
	z.object({
		id: z.string(),
		cardId: z.string().nullable(),
		docId: z.string().nullable(),
		filename: z.string(),
		contentType: z.string(),
		size: z.number().int(),
		sha256: z.string(),
		createdBy: z.string(),
		createdAt: isoDate
	})
);

export const ApiToken = pinned<ApiTokenRow>()(
	z.object({
		id: z.string(),
		principalId: z.string(),
		name: z.string(),
		createdAt: isoDate,
		lastUsedAt: isoDate.nullable(),
		expiresAt: isoDate.nullable(),
		revokedAt: isoDate.nullable()
	})
);

export const Invite = pinned<InviteRow>()(
	z.object({
		id: z.string(),
		codeHash: z.string(),
		createdBy: z.string(),
		expiresAt: isoDate.nullable(),
		usedBy: z.string().nullable(),
		usedAt: isoDate.nullable(),
		createdAt: isoDate
	})
);

export const InstanceSettings = pinned<InstanceSettingsRow>()(
	z.object({
		id: z.number().int(),
		registrationEnabled: z.boolean(),
		inviteOnly: z.boolean(),
		updatedAt: isoDate
	})
);

export const ActivityEvent = pinned<ActivityRow>()(
	z.object({
		id: z.string(),
		boardId: z.string().nullable(),
		cardId: z.string().nullable(),
		docId: z.string().nullable(),
		actorId: z.string(),
		type: z.string(),
		data: z.unknown(),
		createdAt: isoDate
	})
);

export const SearchHit = z.object({
	type: z.enum(['board', 'card', 'doc']),
	id: z.string(),
	title: z.string(),
	snippet: z.string().nullable(),
	boardId: z.string().nullable(),
	inTitle: z.boolean(),
	updatedAt: z.string()
});

export const SearchResults = pinned<SearchResultsShape>()(
	z.object({
		query: z.string(),
		boards: z.array(SearchHit),
		cards: z.array(SearchHit),
		docs: z.array(SearchHit),
		total: z.number().int()
	})
);

/** A backlink: the card side of a card↔doc link (never the card's content). */
export const CardLink = pinned<CardLinkRef>()(
	z.object({
		id: z.string(),
		title: z.string(),
		visibility: Visibility,
		boardId: z.string().nullable()
	})
);

/** A linked doc as it rides along in card payloads: metadata, never content. */
export const LinkedDoc = pinned<DocLinkRef>()(
	z.object({
		id: z.string(),
		title: z.string().nullable(),
		visibility: Visibility.nullable(),
		updatedAt: isoDate
	})
);

export const BoardView = pinned<{ board: BoardRow; columns: ColumnRow[]; cards: CardRow[] }>()(
	z.object({ board: Board, columns: z.array(Column), cards: z.array(Card) })
);

export const CardView = pinned<{
	card: CardRow;
	doc: DocRow;
	assignees: string[];
	labelIds: string[];
	linkedDocs: DocLinkRef[];
	attachments: AttachmentRow[];
}>()(
	z.object({
		card: Card,
		doc: Doc,
		assignees: z.array(z.string()),
		labelIds: z.array(z.string()),
		linkedDocs: z.array(LinkedDoc),
		attachments: z.array(Attachment)
	})
);

export const BoardArchive = pinned<{ columns: ColumnRow[]; cards: CardRow[] }>()(
	z.object({ columns: z.array(Column), cards: z.array(Card) })
);

export const TokenIssued = pinned<{ raw: string; token: ApiTokenRow }>()(
	z.object({ raw: z.string(), token: ApiToken })
);

export const InviteCreated = pinned<{ code: string; invite: InviteRow }>()(
	z.object({ code: z.string(), invite: Invite })
);

export const PrincipalIds = z.array(z.string());

export const Ok = z.object({ ok: z.literal(true) });

export const Health = z.object({ status: z.string() });

export const ApiError = z.object({ error: z.string() });

export const Conflict = z.object({
	error: z.string(),
	currentVersion: z.number().int().optional()
});

/**
 * Component name → schema. The keys become `#/components/schemas/<name>`;
 * operations in spec.ts reference them by key, so a typo is a type error.
 * `Error` (not `ApiError`) is the published component name; the zod constant
 * avoids shadowing the global.
 */
export const responseComponents = {
	Principal,
	PrincipalSummary,
	AdminUser,
	Board,
	Column,
	Card,
	Doc,
	DocRevision,
	Comment,
	Label,
	Attachment,
	ApiToken,
	Invite,
	InstanceSettings,
	ActivityEvent,
	SearchHit,
	SearchResults,
	CardLink,
	LinkedDoc,
	BoardView,
	CardView,
	BoardArchive,
	TokenIssued,
	InviteCreated,
	PrincipalIds,
	Ok,
	Health,
	Error: ApiError,
	Conflict
};

export type ResponseName = keyof typeof responseComponents;

const registry = z.registry<{ id: string }>();
for (const [id, schema] of Object.entries(responseComponents) as [string, z.ZodType][]) {
	schema.register(registry, { id });
}

/**
 * All components as JSON Schema, cross-referencing each other through
 * `#/components/schemas/…`, ready to drop into the OpenAPI document.
 */
export function buildResponseSchemas(): Record<string, Record<string, unknown>> {
	const { schemas } = z.toJSONSchema(registry, {
		uri: (id) => `#/components/schemas/${id}`,
		override: ({ jsonSchema }) => {
			// z.iso.datetime() emits a large validation regex alongside the
			// format; format alone says everything a reader needs.
			if (jsonSchema.format === 'date-time') delete jsonSchema.pattern;
			// Likewise the ±2^53 bounds zod attaches to every .int().
			if (jsonSchema.minimum === Number.MIN_SAFE_INTEGER) delete jsonSchema.minimum;
			if (jsonSchema.maximum === Number.MAX_SAFE_INTEGER) delete jsonSchema.maximum;
		}
	});
	const out: Record<string, Record<string, unknown>> = {};
	for (const [id, schema] of Object.entries(schemas)) {
		// $schema/$id are registry artifacts; inside an OpenAPI document the
		// component's path is its identity.
		const copy: Record<string, unknown> = { ...(schema as Record<string, unknown>) };
		delete copy.$schema;
		delete copy.$id;
		out[id] = copy;
	}
	return out;
}
