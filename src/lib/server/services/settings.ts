import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { instanceSettings } from '../db/schema';
import { assertInstanceAdmin, type Actor } from './access';

export type InstanceSettings = typeof instanceSettings.$inferSelect;

/**
 * The single settings row, seeded by the migration. Readable without a role:
 * it holds only the registration toggles, which the public register surface
 * must know anyway.
 */
export function getInstanceSettings(db: Db): InstanceSettings {
	const row = db.select().from(instanceSettings).where(eq(instanceSettings.id, 1)).get();
	if (!row) throw new Error('instance_settings row missing — migrations not applied?');
	return row;
}

export function updateInstanceSettings(
	db: Db,
	actor: Actor,
	args: { registrationEnabled?: boolean; inviteOnly?: boolean }
): InstanceSettings {
	assertInstanceAdmin(db, actor);
	const patch: Partial<InstanceSettings> = {};
	if (args.registrationEnabled !== undefined) patch.registrationEnabled = args.registrationEnabled;
	if (args.inviteOnly !== undefined) patch.inviteOnly = args.inviteOnly;
	if (Object.keys(patch).length === 0) return getInstanceSettings(db);
	return db
		.update(instanceSettings)
		.set(patch)
		.where(eq(instanceSettings.id, 1))
		.returning()
		.get()!;
}
