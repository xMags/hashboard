import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { labels } from '../db/schema';
import { ConflictError, NotFoundError, ValidationError } from '../errors';

export type Label = typeof labels.$inferSelect;

// Labels are a global, trusted-workspace palette: no per-label ownership or
// visibility, any principal may manage them.
export function createLabel(db: Db, args: { name: string; color: string }): Label {
	if (!args.name.trim()) throw new ValidationError('label name must not be empty');
	if (!args.color.trim()) throw new ValidationError('label color must not be empty');
	try {
		return db.insert(labels).values({ name: args.name, color: args.color }).returning().get();
	} catch (e) {
		if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
			throw new ConflictError(`label '${args.name}' already exists`);
		}
		throw e;
	}
}

export function listLabels(db: Db): Label[] {
	return db.select().from(labels).orderBy(asc(labels.name)).all();
}

export function updateLabel(db: Db, id: string, patch: { name?: string; color?: string }): Label {
	if (patch.name !== undefined && !patch.name.trim()) {
		throw new ValidationError('label name must not be empty');
	}
	try {
		const updated = db.update(labels).set(patch).where(eq(labels.id, id)).returning().get();
		if (!updated) throw new NotFoundError('label');
		return updated;
	} catch (e) {
		if ((e as { code?: string }).code === 'SQLITE_CONSTRAINT_UNIQUE') {
			throw new ConflictError(`label '${patch.name}' already exists`);
		}
		throw e;
	}
}

/** Hard delete; card_labels rows cascade away. */
export function deleteLabel(db: Db, id: string): void {
	const deleted = db.delete(labels).where(eq(labels.id, id)).returning().get();
	if (!deleted) throw new NotFoundError('label');
}
