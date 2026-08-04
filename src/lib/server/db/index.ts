import { building } from '$app/environment';
import { env } from '$env/dynamic/private';
import { applyMigrations, createDb } from './client';

// Self-migrate on boot, so an upgrade is pull + build + restart with no
// separate migrate step. Running at module scope is what makes it safe: the
// first import connects and migrates before any query can execute, and
// better-sqlite3 is sync so nothing interleaves. Resolving `drizzle` against
// the working directory is the same assumption a relative DATABASE_URL
// already makes (vite, pm2 and the Docker image all pin it to the app root);
// a missing folder fails the boot loudly, which beats serving a stale
// schema. `npm run db:migrate` remains for migrating without starting the
// app.
function boot() {
	if (!env.DATABASE_URL) throw new Error('DATABASE_URL is not set');
	const db = createDb(env.DATABASE_URL);
	applyMigrations(db);
	return db;
}

// SvelteKit's postbuild analysis imports every server chunk, so this module
// scope also runs during `vite build` — unguarded, a build would open and
// migrate whatever database .env points at, and fail outright where none
// exists (the Docker build stage). Nothing queries during analysis, so the
// undefined never escapes.
export const db = building ? (undefined as unknown as ReturnType<typeof boot>) : boot();
