import { sql } from 'drizzle-orm';
import {
	check,
	index,
	integer,
	primaryKey,
	sqliteTable,
	text,
	uniqueIndex,
	type AnySQLiteColumn
} from 'drizzle-orm/sqlite-core';
import { BOARD_ICON_NAMES } from '../../board-icons';
import { LABEL_COLORS } from '../../labels';

const id = () =>
	text('id')
		.primaryKey()
		.$defaultFn(() => crypto.randomUUID());

const createdAt = () =>
	integer('created_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date());

const updatedAt = () =>
	integer('updated_at', { mode: 'timestamp_ms' })
		.notNull()
		.$defaultFn(() => new Date())
		.$onUpdate(() => new Date());

// Humans and agents share one table. An agent is a way its owner uses the
// platform: authorization resolves through owner_id, attribution stays the
// agent's own identity.
// Roles are instance-wide: 'admin' manages users/settings/invites; 'super' is
// the bootstrap admin (earliest human) and can never be modified by another
// admin. Agents never carry a role; they inherit their owner's.
export const principals = sqliteTable(
	'principals',
	{
		id: id(),
		kind: text('kind', { enum: ['human', 'agent'] }).notNull(),
		displayName: text('display_name').notNull(),
		email: text('email'),
		oidcSubject: text('oidc_subject'),
		/** The account id a human signs in with through the sign-in add-on; see auth/addon.ts. */
		externalUserId: text('external_user_id'),
		/** That account's username on the service, refreshed at every sign-in; for display only. */
		externalUsername: text('external_username'),
		ownerId: text('owner_id').references((): AnySQLiteColumn => principals.id),
		role: text('role', { enum: ['user', 'admin', 'super'] })
			.notNull()
			.default('user'),
		/**
		 * Deactivation, for agents. There is no DELETE: ten columns across
		 * boards, cards, docs, comments and activity reference a principal, and
		 * every one of them is the record of something that principal did. An
		 * agent's whole promise is that its work is attributed like a human's,
		 * so removing it by cascade would rewrite exactly the history the
		 * feature exists to keep. Disabled means: cannot authenticate, cannot be
		 * assigned, still named everywhere it already appears.
		 */
		disabledAt: integer('disabled_at', { mode: 'timestamp_ms' }),
		/**
		 * A picture: the digest of its bytes (which also names the file, see
		 * storage.ts#avatarPath, and versions its URL) and the image type sniffed
		 * from those bytes. Both null together means initials. An agent's is set
		 * by its owner's household; a human's is copied from the sign-in add-on
		 * at every sign-in, so that service stays the authority on it.
		 */
		avatarSha256: text('avatar_sha256'),
		avatarType: text('avatar_type'),
		createdAt: createdAt()
	},
	(t) => [
		uniqueIndex('principals_oidc_subject_uq').on(t.oidcSubject),
		uniqueIndex('principals_external_user_id_uq').on(t.externalUserId),
		check(
			'principals_agent_owner_ck',
			sql`(${t.kind} = 'human' AND ${t.ownerId} IS NULL) OR (${t.kind} = 'agent' AND ${t.ownerId} IS NOT NULL)`
		),
		check('principals_role_ck', sql`${t.role} IN ('user', 'admin', 'super')`),
		check('principals_agent_role_ck', sql`${t.kind} = 'human' OR ${t.role} = 'user'`)
		// "Only agents can be disabled" is deliberately NOT a CHECK, unlike the
		// invariants above. Adding one to an existing table forces SQLite to
		// rebuild it (create-copy-drop-rename), workable now that migrations
		// run with FK enforcement off (client.ts#applyMigrations), but still a
		// rewrite of the most-referenced table in the schema, with only a
		// post-commit foreign_key_check behind it. Not worth it for this rule;
		// `disableAgent` enforces it instead.
	]
);

// Local username/password login, separate from principals on purpose: Actor is
// the raw principals row and flows into API responses, so the hash must live
// where it can never be selected by accident. Humans only (service-enforced:
// a CHECK can't reach across tables). Usernames are stored lowercase.
export const localCredentials = sqliteTable('local_credentials', {
	principalId: text('principal_id')
		.primaryKey()
		.references(() => principals.id, { onDelete: 'cascade' }),
	username: text('username').notNull().unique('local_credentials_username_uq'),
	passwordHash: text('password_hash').notNull(),
	createdAt: createdAt(),
	updatedAt: updatedAt()
});

// Instance-wide toggles, a single CHECK-pinned row seeded by the migration.
// registration_enabled is the master switch for local registration (OIDC
// provisioning is governed by the IdP); invite_only additionally requires a
// valid invite code. Both default OFF; a fresh instance bootstraps through
// the zero-humans exception in registerLocal.
export const instanceSettings = sqliteTable(
	'instance_settings',
	{
		id: integer('id').primaryKey(),
		registrationEnabled: integer('registration_enabled', { mode: 'boolean' })
			.notNull()
			.default(false),
		inviteOnly: integer('invite_only', { mode: 'boolean' }).notNull().default(false),
		updatedAt: updatedAt()
	},
	(t) => [check('instance_settings_single_row_ck', sql`${t.id} = 1`)]
);

// Single-use registration invites. Same hygiene as api_tokens: only the hash
// is stored, the raw code is shown once at creation.
export const invites = sqliteTable('invites', {
	id: id(),
	codeHash: text('code_hash').notNull().unique('invites_code_hash_uq'),
	createdBy: text('created_by')
		.notNull()
		.references(() => principals.id),
	expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
	usedBy: text('used_by').references(() => principals.id),
	usedAt: integer('used_at', { mode: 'timestamp_ms' }),
	createdAt: createdAt()
});

export const apiTokens = sqliteTable(
	'api_tokens',
	{
		id: id(),
		principalId: text('principal_id')
			.notNull()
			.references(() => principals.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		tokenHash: text('token_hash').notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }),
		revokedAt: integer('revoked_at', { mode: 'timestamp_ms' })
	},
	(t) => [
		uniqueIndex('api_tokens_hash_uq').on(t.tokenHash),
		index('api_tokens_principal_idx').on(t.principalId)
	]
);

// NOTE on all three visibility columns: the enum is TypeScript-level only (no
// CHECK; values are service-validated), and the SQL DEFAULT 'public' is
// vestigial. SQLite cannot change a column default without rebuilding the
// table, ceremony a cosmetic default doesn't justify (see the migration note
// in CLAUDE.md), so services write the real default ('private') explicitly
// on every insert.
export const boards = sqliteTable('boards', {
	id: id(),
	name: text('name').notNull(),
	description: text('description'),
	// How the board looks in lists. Null means automatic: the name's first
	// letter, and a colour derived from the id.
	icon: text('icon', { enum: BOARD_ICON_NAMES }),
	color: text('color', { enum: LABEL_COLORS }),
	visibility: text('visibility', { enum: ['public', 'link-read', 'link-write', 'private'] })
		.notNull()
		.default('public'),
	createdBy: text('created_by')
		.notNull()
		.references(() => principals.id),
	createdAt: createdAt(),
	updatedAt: updatedAt(),
	archivedAt: integer('archived_at', { mode: 'timestamp_ms' })
});

export const columns = sqliteTable(
	'columns',
	{
		id: id(),
		boardId: text('board_id')
			.notNull()
			.references(() => boards.id, { onDelete: 'cascade' }),
		name: text('name').notNull(),
		pos: text('pos').notNull(),
		createdAt: createdAt(),
		archivedAt: integer('archived_at', { mode: 'timestamp_ms' })
	},
	(t) => [index('columns_board_idx').on(t.boardId)]
);

// One docs table backs both card descriptions and standalone documents.
// Card docs carry NULL visibility: they inherit the owning card's, so the
// two can never disagree.
export const docs = sqliteTable(
	'docs',
	{
		id: id(),
		kind: text('kind', { enum: ['card', 'standalone'] }).notNull(),
		boardId: text('board_id').references(() => boards.id, { onDelete: 'set null' }),
		title: text('title'),
		content: text('content').notNull().default(''),
		version: integer('version').notNull().default(0),
		visibility: text('visibility', { enum: ['public', 'link-read', 'link-write', 'private'] }),
		createdBy: text('created_by')
			.notNull()
			.references(() => principals.id),
		updatedBy: text('updated_by')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('docs_board_idx').on(t.boardId),
		check(
			'docs_visibility_kind_ck',
			sql`(${t.kind} = 'card' AND ${t.visibility} IS NULL) OR (${t.kind} = 'standalone' AND ${t.visibility} IS NOT NULL)`
		)
	]
);

export const docRevisions = sqliteTable(
	'doc_revisions',
	{
		id: id(),
		docId: text('doc_id')
			.notNull()
			.references(() => docs.id, { onDelete: 'cascade' }),
		version: integer('version').notNull(),
		content: text('content').notNull(),
		authorId: text('author_id')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('doc_revisions_doc_version_uq').on(t.docId, t.version)]
);

// board_id/column_id/pos are null together: a loose card lives outside any
// board (inbox, direct link) and can be placed onto one later.
export const cards = sqliteTable(
	'cards',
	{
		id: id(),
		boardId: text('board_id').references(() => boards.id),
		columnId: text('column_id').references(() => columns.id),
		pos: text('pos'),
		docId: text('doc_id')
			.notNull()
			.references(() => docs.id),
		title: text('title').notNull(),
		visibility: text('visibility', { enum: ['public', 'link-read', 'link-write', 'private'] })
			.notNull()
			.default('public'),
		dueAt: integer('due_at', { mode: 'timestamp_ms' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt(),
		updatedAt: updatedAt(),
		archivedAt: integer('archived_at', { mode: 'timestamp_ms' })
	},
	(t) => [
		uniqueIndex('cards_doc_uq').on(t.docId),
		index('cards_board_idx').on(t.boardId),
		index('cards_column_idx').on(t.columnId),
		check(
			'cards_placement_ck',
			sql`(${t.boardId} IS NULL AND ${t.columnId} IS NULL AND ${t.pos} IS NULL) OR (${t.boardId} IS NOT NULL AND ${t.columnId} IS NOT NULL AND ${t.pos} IS NOT NULL)`
		)
	]
);

// Labels are a global, instance-wide palette: card metadata must not depend
// on placement, so loose cards and board cards share the same labels.
export const labels = sqliteTable(
	'labels',
	{
		id: id(),
		name: text('name').notNull(),
		color: text('color').notNull(),
		createdAt: createdAt()
	},
	(t) => [uniqueIndex('labels_name_uq').on(t.name)]
);

export const cardLabels = sqliteTable(
	'card_labels',
	{
		cardId: text('card_id')
			.notNull()
			.references(() => cards.id, { onDelete: 'cascade' }),
		labelId: text('label_id')
			.notNull()
			.references(() => labels.id, { onDelete: 'cascade' })
	},
	(t) => [primaryKey({ columns: [t.cardId, t.labelId] })]
);

// Assignment doubles as sharing: assignees of a private card can see it.
export const cardAssignees = sqliteTable(
	'card_assignees',
	{
		cardId: text('card_id')
			.notNull()
			.references(() => cards.id, { onDelete: 'cascade' }),
		principalId: text('principal_id')
			.notNull()
			.references(() => principals.id, { onDelete: 'cascade' }),
		assignedBy: text('assigned_by')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt()
	},
	(t) => [
		primaryKey({ columns: [t.cardId, t.principalId] }),
		index('card_assignees_principal_idx').on(t.principalId)
	]
);

// A card referencing a document: many-to-many, distinct from the one-to-one
// ownership of a card's description (cards.doc_id). Standalone docs only,
// service-enforced (a CHECK cannot reach across tables). Deleting either end
// deletes the link; the activity log keeps the story via data.docId.
export const cardDocLinks = sqliteTable(
	'card_doc_links',
	{
		cardId: text('card_id')
			.notNull()
			.references(() => cards.id, { onDelete: 'cascade' }),
		docId: text('doc_id')
			.notNull()
			.references(() => docs.id, { onDelete: 'cascade' }),
		createdBy: text('created_by')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt()
	},
	(t) => [primaryKey({ columns: [t.cardId, t.docId] }), index('card_doc_links_doc_idx').on(t.docId)]
);

// A file attached to exactly one card or standalone document. The subject XOR
// mirrors `comments`; it is a CHECK from the start because SQLite cannot gain
// one later without rebuilding the table (heavyweight; see the migration
// note in CLAUDE.md), so the shape was decided before the first row existed.
//
// CARD DESCRIPTION DOCS ARE NOT VALID SUBJECTS (service-enforced, like
// card_doc_links: a CHECK cannot reach across tables). A card's description
// is the card's body, so a file dropped into it belongs to the CARD; without
// that rule one card would show two attachment lists that no rule keeps in
// agreement.
//
// The bytes live on disk, not here: better-sqlite3 hands back whole buffers
// synchronously, so a blob column would mean loading every file entirely into
// memory to serve it, and would bloat the database file that README tells you
// to `VACUUM INTO` for backups. The path is DERIVED from `id` (see
// server/storage.ts) rather than stored; a path column is one that can lie.
//
// No visibility column: the subject's is authoritative, exactly as a card
// doc's is its card's. `sha256` is the ETag source, not a dedup key.
export const attachments = sqliteTable(
	'attachments',
	{
		id: id(),
		cardId: text('card_id').references(() => cards.id, { onDelete: 'cascade' }),
		docId: text('doc_id').references(() => docs.id, { onDelete: 'cascade' }),
		/** As uploaded, sanitized for display. NEVER used to build a path. */
		filename: text('filename').notNull(),
		/** Resolved server-side from an allowlist; the client's claim is not stored. */
		contentType: text('content_type').notNull(),
		size: integer('size').notNull(),
		sha256: text('sha256').notNull(),
		createdBy: text('created_by')
			.notNull()
			.references(() => principals.id),
		createdAt: createdAt()
	},
	(t) => [
		index('attachments_card_idx').on(t.cardId),
		index('attachments_doc_idx').on(t.docId),
		check('attachments_subject_ck', sql`(${t.cardId} IS NULL) + (${t.docId} IS NULL) = 1`)
	]
);

export const comments = sqliteTable(
	'comments',
	{
		id: id(),
		cardId: text('card_id').references(() => cards.id, { onDelete: 'cascade' }),
		docId: text('doc_id').references(() => docs.id, { onDelete: 'cascade' }),
		authorId: text('author_id')
			.notNull()
			.references(() => principals.id),
		body: text('body').notNull(),
		createdAt: createdAt(),
		updatedAt: updatedAt()
	},
	(t) => [
		index('comments_card_idx').on(t.cardId),
		index('comments_doc_idx').on(t.docId),
		check('comments_subject_ck', sql`(${t.cardId} IS NULL) + (${t.docId} IS NULL) = 1`)
	]
);

// Append-only event log; object FKs SET NULL so history outlives deletions.
export const activity = sqliteTable(
	'activity',
	{
		id: id(),
		boardId: text('board_id').references(() => boards.id, { onDelete: 'set null' }),
		cardId: text('card_id').references(() => cards.id, { onDelete: 'set null' }),
		docId: text('doc_id').references(() => docs.id, { onDelete: 'set null' }),
		actorId: text('actor_id')
			.notNull()
			.references(() => principals.id),
		type: text('type').notNull(),
		data: text('data', { mode: 'json' }),
		createdAt: createdAt()
	},
	(t) => [
		index('activity_board_created_idx').on(t.boardId, t.createdAt),
		index('activity_card_created_idx').on(t.cardId, t.createdAt),
		index('activity_doc_created_idx').on(t.docId, t.createdAt)
	]
);

// Browser sessions for humans (agents authenticate with api_tokens instead).
// Same hygiene as api_tokens: only a hash of the session token is stored.
export const sessions = sqliteTable(
	'sessions',
	{
		id: id(),
		principalId: text('principal_id')
			.notNull()
			.references(() => principals.id, { onDelete: 'cascade' }),
		tokenHash: text('token_hash').notNull(),
		createdAt: createdAt(),
		lastUsedAt: integer('last_used_at', { mode: 'timestamp_ms' }),
		expiresAt: integer('expires_at', { mode: 'timestamp_ms' }).notNull()
	},
	(t) => [
		uniqueIndex('sessions_hash_uq').on(t.tokenHash),
		index('sessions_principal_idx').on(t.principalId)
	]
);
