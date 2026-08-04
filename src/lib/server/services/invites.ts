import { and, eq, gt, isNull, or } from 'drizzle-orm';
import type { Db } from '../db/client';
import { invites } from '../db/schema';
import { NotFoundError, ValidationError } from '../errors';
import { generateSecret, hashSecret } from '../secrets';
import { assertInstanceAdmin, type Actor } from './access';

export type Invite = typeof invites.$inferSelect;

/** The raw code exists only in this return value — the table stores its hash. */
export function createInvite(
	db: Db,
	actor: Actor,
	args: { expiresAt?: Date | null } = {}
): { raw: string; invite: Invite } {
	assertInstanceAdmin(db, actor);
	if (args.expiresAt && args.expiresAt.getTime() <= Date.now()) {
		throw new ValidationError('expiresAt must be in the future');
	}
	const raw = generateSecret('hbi_');
	const invite = db
		.insert(invites)
		.values({
			codeHash: hashSecret(raw),
			createdBy: actor.id,
			expiresAt: args.expiresAt ?? null
		})
		.returning()
		.get();
	return { raw, invite };
}

export function listInvites(db: Db, actor: Actor): Invite[] {
	assertInstanceAdmin(db, actor);
	return db.select().from(invites).all();
}

/** Revoke an unused invite. Used invites stay — they're the audit trail. */
export function deleteInvite(db: Db, actor: Actor, id: string): void {
	assertInstanceAdmin(db, actor);
	const invite = db.select().from(invites).where(eq(invites.id, id)).get();
	if (!invite) throw new NotFoundError('invite');
	if (invite.usedBy) throw new ValidationError('invite already used; it cannot be revoked');
	db.delete(invites).where(eq(invites.id, id)).run();
}

/**
 * Burn an invite for a registration, atomically: single-use and expiry live in
 * the UPDATE's WHERE, so two registrations racing on one code can't both pass,
 * and a used invite's audit fields are never overwritten. Call inside the
 * registration transaction. One generic error on purpose — the code's holder
 * doesn't need to learn which precondition failed.
 */
export function consumeInvite(tx: Db, rawCode: string, principalId: string): void {
	const now = new Date();
	const result = tx
		.update(invites)
		.set({ usedBy: principalId, usedAt: now })
		.where(
			and(
				eq(invites.codeHash, hashSecret(rawCode)),
				isNull(invites.usedBy),
				or(isNull(invites.expiresAt), gt(invites.expiresAt, now))
			)
		)
		.returning({ id: invites.id })
		.get();
	if (!result) throw new ValidationError('invalid, expired, or already-used invite code');
}
