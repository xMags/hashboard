import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import type { RunResult } from 'better-sqlite3';
import { drizzle, type BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';
import type { BaseSQLiteDatabase } from 'drizzle-orm/sqlite-core';
import * as schema from './schema';

// The base type is what services accept: both the database handle and a
// transaction handle satisfy it, so a service helper can run inside another
// service's transaction.
export type Db = BaseSQLiteDatabase<'sync', RunResult, typeof schema>;

// drizzle() exposes the raw better-sqlite3 handle as `$client` on its return
// type (an intersection, not a member of BetterSQLite3Database itself), so
// the annotations below must carry it for applyMigrations to reach pragmas.
type SqliteClient = InstanceType<typeof Database>;

export function createDb(
	url: string
): BetterSQLite3Database<typeof schema> & { $client: SqliteClient } {
	// SQLite creates a missing database file but not its folder, and the
	// default DATABASE_URL lives in data/, which a fresh clone doesn't have.
	if (url !== ':memory:') mkdirSync(dirname(url), { recursive: true });
	const client = new Database(url);
	// SQLite enforces neither by default; both are per-connection settings.
	client.pragma('journal_mode = WAL');
	client.pragma('foreign_keys = ON');
	return drizzle(client, { schema });
}

// Applies the committed migrations in drizzle/ (cwd-relative, like a relative
// DATABASE_URL). FK enforcement must be off while the migrator runs: SQLite
// executes a table rebuild (drop column, add CHECK, …) as create-new → copy →
// DROP TABLE → rename, and with enforcement on that DROP fails against any
// populated inbound foreign keys. Only the connection can lift enforcement:
// `PRAGMA foreign_keys` is a no-op inside a transaction, and drizzle's
// migrator wraps all pending migrations in one, so migration SQL can never
// do it for itself. The foreign_key_check afterwards stands in for the
// enforcement that was off, but it runs after the migrator's COMMIT: it
// detects a bad migration rather than rolling it back, which is why CLAUDE.md
// mandates rehearsing migrations against a snapshot of a populated database.
// Mirrored in scripts/migrate.mjs (plain JS; production installs can't run
// these TS sources); keep the two in sync.
export function applyMigrations(
	db: BetterSQLite3Database<typeof schema> & { $client: SqliteClient }
): void {
	const client = db.$client;
	client.pragma('foreign_keys = OFF');
	try {
		migrate(db, { migrationsFolder: 'drizzle' });
	} finally {
		client.pragma('foreign_keys = ON');
	}
	const violations = client.pragma('foreign_key_check') as unknown[];
	if (violations.length > 0) {
		throw new Error(
			`foreign_key_check reported violations after migration: ${JSON.stringify(violations)}`
		);
	}
}
