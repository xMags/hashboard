// Applies the committed migrations in drizzle/ to DATABASE_URL.
//
// This deliberately uses drizzle-orm's runtime migrator instead of drizzle-kit:
// drizzle-kit is a development tool living in devDependencies, so a production
// install (`npm ci --omit=dev`) could never run its own migrations. drizzle-orm
// is a runtime dependency and the migrator needs nothing but the SQL folder.
//
// This mirrors applyMigrations in src/lib/server/db/client.ts (which a
// production install can't run; it's TypeScript); keep the two in sync.
import Database from 'better-sqlite3';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';
import { drizzle } from 'drizzle-orm/better-sqlite3';
import { migrate } from 'drizzle-orm/better-sqlite3/migrator';

const url = process.env.DATABASE_URL;
if (!url) {
	console.error('DATABASE_URL is not set (run via `npm run db:migrate`, which loads .env)');
	process.exit(1);
}

// Same as createDb: SQLite won't create the database's folder (data/ by default).
if (url !== ':memory:') mkdirSync(dirname(url), { recursive: true });
const client = new Database(url);
client.pragma('journal_mode = WAL');
// OFF, and explicitly so: better-sqlite3 compiles SQLite with enforcement on
// by default. A table rebuild's DROP fails against populated inbound foreign
// keys otherwise, and only the connection can lift enforcement: the pragma is
// a no-op inside the transaction drizzle's migrator wraps migrations in.
client.pragma('foreign_keys = OFF');

migrate(drizzle(client), { migrationsFolder: 'drizzle' });

// With enforcement off during the run, verify the result. This executes after
// the migrator's COMMIT: it detects a bad migration rather than rolling it
// back, which is why migrations are rehearsed against a VACUUM INTO snapshot
// of a populated database first (see CLAUDE.md).
const violations = client.pragma('foreign_key_check');
if (violations.length > 0) {
	console.error('foreign_key_check reported violations after migration:');
	console.error(JSON.stringify(violations, null, '\t'));
	process.exit(1);
}
console.log(`migrations applied to ${url}`);
