import { applyMigrations, createDb } from './client';
import type { BetterSQLite3Database } from 'drizzle-orm/better-sqlite3';
import type * as schema from './schema';

/** Fresh in-memory database with the real migrations applied. */
export function testDb(): BetterSQLite3Database<typeof schema> {
	const db = createDb(':memory:');
	applyMigrations(db);
	return db;
}
