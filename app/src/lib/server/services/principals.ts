import { and, count, eq, inArray, ne } from 'drizzle-orm';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import type { Db } from '../db/client';
import { cardAssignees, cards, localCredentials, principals } from '../db/schema';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { removeAvatar, sha256Of, writeAvatar } from '../storage';
import { MAX_AVATAR_BYTES, sniffAvatarType } from '../uploads';
import { household, type Actor } from './access';
import { record } from './activity';

/**
 * How many humans exist: the bootstrap gate shared by both sign-in paths.
 * The migration-seeded Guest is kind 'human' but is nobody: counting it would
 * make a fresh instance look populated, so the first real registrant would
 * neither bootstrap to super nor see the open-registration path.
 */
export function humanCount(db: Db): number {
	return db
		.select({ n: count() })
		.from(principals)
		.where(and(eq(principals.kind, 'human'), ne(principals.id, GUEST_PRINCIPAL_ID)))
		.get()!.n;
}

/** Login upsert: find by OIDC subject, refreshing profile fields on change. */
export function ensureHumanFromOidc(
	db: Db,
	args: { subject: string; email: string; displayName: string }
): Actor {
	const existing = db
		.select()
		.from(principals)
		.where(eq(principals.oidcSubject, args.subject))
		.get();
	if (existing) {
		if (existing.email === args.email && existing.displayName === args.displayName) {
			return existing;
		}
		return db
			.update(principals)
			.set({ email: args.email, displayName: args.displayName })
			.where(eq(principals.id, existing.id))
			.returning()
			.get()!;
	}
	// The first human to ever sign in becomes the superadmin, exactly like the
	// first local registration. Without this, an OIDC-first instance has no
	// admin and no way to mint one: setRole caps at 'admin' and itself
	// requires an admin. In-transaction so two racing first logins cannot
	// both bootstrap.
	return db.transaction((tx) => {
		const bootstrap = humanCount(tx) === 0;
		return tx
			.insert(principals)
			.values({
				kind: 'human',
				displayName: args.displayName,
				email: args.email,
				oidcSubject: args.subject,
				role: bootstrap ? 'super' : 'user'
			})
			.returning()
			.get();
	});
}

/**
 * Sign-in through the sign-in add-on: find the human by the service's account
 * id, or create one. No email is recorded (such services need not share one);
 * the display name follows the service's profile on every sign-in. Whether the
 * account may sign in at all is decided before this is called (auth/addon.ts).
 *
 * Like the OIDC path, the first human ever becomes the superadmin, decided in
 * the same transaction as the insert.
 */
export function ensureHumanFromExternal(
	db: Db,
	args: {
		externalId: string;
		displayName: string;
		/** Undefined when the service does not share one; null when the account has none. */
		username?: string | null;
		/** As `username`: undefined leaves the current picture alone, null removes it. */
		picture?: Uint8Array | null;
	}
): Actor {
	if (!args.externalId) throw new ValidationError('external account id must not be empty');
	const displayName = args.displayName.trim() || args.externalId;
	const profile: { displayName: string; externalUsername?: string | null } = { displayName };
	if (args.username !== undefined) profile.externalUsername = args.username?.trim() || null;

	const human = db.transaction((tx) => {
		const existing = tx
			.select()
			.from(principals)
			.where(eq(principals.externalUserId, args.externalId))
			.get();
		if (existing) {
			const unchanged =
				existing.displayName === profile.displayName &&
				(profile.externalUsername === undefined ||
					existing.externalUsername === profile.externalUsername);
			if (unchanged) return existing;
			return tx
				.update(principals)
				.set(profile)
				.where(eq(principals.id, existing.id))
				.returning()
				.get()!;
		}
		const bootstrap = humanCount(tx) === 0;
		return tx
			.insert(principals)
			.values({
				kind: 'human',
				...profile,
				externalUserId: args.externalId,
				role: bootstrap ? 'super' : 'user'
			})
			.returning()
			.get();
	});

	return syncExternalPicture(db, human, args.picture);
}

/**
 * Mirror the sign-in service's picture after the account itself is settled
 * (a new account needs its id before its file can be named).
 *
 * The picture is cosmetic, so it never fails a sign-in: one this instance
 * cannot draw (too large, an unknown format) is skipped with a warning and the
 * previous picture, if any, stays. Unchanged bytes touch nothing.
 */
function syncExternalPicture(db: Db, human: Actor, picture: Uint8Array | null | undefined): Actor {
	if (picture === undefined) return human;
	if (picture === null) return human.avatarSha256 ? replaceAvatar(db, human.id, null) : human;
	const checked = checkAvatar(picture);
	if (!checked.ok) {
		console.warn(`sign-in picture for ${human.id} skipped: ${checked.reason}`);
		return human;
	}
	if (human.avatarSha256 === sha256Of(picture)) return human;
	return replaceAvatar(db, human.id, { bytes: picture, type: checked.type });
}

/** Agents always belong to the actor's household owner, never to another agent. */
export function createAgent(db: Db, actor: Actor, args: { displayName: string }): Actor {
	if (!args.displayName.trim()) throw new ValidationError('agent displayName must not be empty');
	const ownerId = actor.kind === 'agent' ? actor.ownerId! : actor.id;
	return db
		.insert(principals)
		.values({ kind: 'agent', displayName: args.displayName, ownerId })
		.returning()
		.get();
}

/**
 * The agent, if the actor's household owns it.
 *
 * `household` is the owner plus every agent under them, so an agent is in it
 * exactly when the actor is its owner (or a sibling agent acting for that
 * owner). Instance admins are deliberately NOT given a way in here: an agent
 * acts with its owner's credentials, so its lifecycle is the owner's business.
 */
function ownedAgent(db: Db, actor: Actor, id: string, change = 'deactivated') {
	const agent = db.select().from(principals).where(eq(principals.id, id)).get();
	if (!agent) throw new NotFoundError('agent');
	if (agent.kind !== 'agent') throw new ValidationError(`only agents can be ${change}`);
	if (!household(db, actor).includes(agent.id)) {
		throw new ForbiddenError('cannot change an agent outside your household');
	}
	return agent;
}

/**
 * Deactivate an agent. There is no delete; see `principals.disabled_at`.
 *
 * Two things stop as of now: its tokens no longer authenticate (`verifyToken`),
 * and it comes off every card it was assigned to. The unassignments are
 * recorded per card rather than performed silently, because a card's feed is
 * the account of what happened to that card, and an assignee disappearing with
 * no entry is a hole in it. Everything the agent already did keeps its name.
 *
 * Idempotent: disabling a disabled agent changes nothing and records nothing.
 */
export function disableAgent(db: Db, actor: Actor, id: string): Actor {
	const agent = ownedAgent(db, actor, id);
	if (agent.disabledAt) return agent;

	return db.transaction((tx) => {
		const dropped = tx
			.delete(cardAssignees)
			.where(eq(cardAssignees.principalId, agent.id))
			.returning({ cardId: cardAssignees.cardId })
			.all();

		for (const { cardId } of dropped) {
			// The board id travels on the event so board feeds show it too.
			const card = tx
				.select({ boardId: cards.boardId })
				.from(cards)
				.where(eq(cards.id, cardId))
				.get();
			record(tx, {
				actorId: actor.id,
				type: 'card.unassigned',
				boardId: card?.boardId ?? null,
				cardId,
				data: { principalId: agent.id }
			});
		}

		record(tx, { actorId: actor.id, type: 'agent.disabled', data: { principalId: agent.id } });

		return tx
			.update(principals)
			.set({ disabledAt: new Date() })
			.where(eq(principals.id, agent.id))
			.returning()
			.get()!;
	});
}

/**
 * Reactivate an agent: it can authenticate and be assigned again.
 *
 * The assignments dropped at deactivation do NOT come back. They were removed,
 * not suspended, and re-adding them would resurrect work allocations the owner
 * may well have handed to someone else in the meantime.
 */
export function enableAgent(db: Db, actor: Actor, id: string): Actor {
	const agent = ownedAgent(db, actor, id);
	if (!agent.disabledAt) return agent;

	return db.transaction((tx) => {
		record(tx, { actorId: actor.id, type: 'agent.enabled', data: { principalId: agent.id } });
		return tx
			.update(principals)
			.set({ disabledAt: null })
			.where(eq(principals.id, agent.id))
			.returning()
			.get()!;
	});
}

/** Why a picture was refused, or its sniffed type when it is usable. */
function checkAvatar(
	bytes: Uint8Array
): { ok: true; type: string } | { ok: false; reason: string } {
	if (bytes.byteLength === 0) return { ok: false, reason: 'the image is empty' };
	if (bytes.byteLength > MAX_AVATAR_BYTES) {
		return { ok: false, reason: `the image is larger than ${MAX_AVATAR_BYTES / 1024} KB` };
	}
	const type = sniffAvatarType(bytes);
	if (!type) return { ok: false, reason: 'the picture must be a PNG, JPEG, WebP or GIF image' };
	return { ok: true, type };
}

/**
 * Point a principal at new picture bytes (already checked), or at none.
 *
 * File first, row second, previous file last; see storage.ts#avatarPath. The
 * previous digest is read inside the transaction, so two racing writers each
 * remove the file the other one replaced, and the picture the row ends up
 * naming is always on disk. Removal is row first, file second, for the same
 * reason: an interruption can only ever leave an orphan file.
 *
 * Not recorded in activity: a picture changes how a name is drawn, not
 * anything anyone did to a board, card or document.
 */
function replaceAvatar(
	db: Db,
	id: string,
	next: { bytes: Uint8Array; type: string } | null
): Actor {
	const sha256 = next ? sha256Of(next.bytes) : null;
	if (next && sha256) writeAvatar(id, sha256, next.bytes);

	const { principal, previous } = db.transaction((tx) => {
		const before = tx
			.select({ sha: principals.avatarSha256 })
			.from(principals)
			.where(eq(principals.id, id))
			.get();
		const updated = tx
			.update(principals)
			.set({ avatarSha256: sha256, avatarType: next?.type ?? null })
			.where(eq(principals.id, id))
			.returning()
			.get()!;
		return { principal: updated, previous: before?.sha ?? null };
	});
	if (previous && previous !== sha256) removeAvatar(id, previous);
	return principal;
}

/**
 * Give an agent a picture, replacing any it had. Same authority as the rest
 * of an agent's lifecycle: its owner's household. The bytes must be a PNG,
 * JPEG, WebP or GIF (sniffed, see `sniffAvatarType`) under `MAX_AVATAR_BYTES`.
 */
export function setAgentAvatar(db: Db, actor: Actor, id: string, bytes: Uint8Array): Actor {
	ownedAgent(db, actor, id, 'given a picture');
	const checked = checkAvatar(bytes);
	if (!checked.ok) throw new ValidationError(checked.reason);
	return replaceAvatar(db, id, { bytes, type: checked.type });
}

/** Back to initials. Idempotent: an agent without a picture is returned as is. */
export function removeAgentAvatar(db: Db, actor: Actor, id: string): Actor {
	ownedAgent(db, actor, id, 'given a picture');
	return replaceAvatar(db, id, null);
}

/**
 * A principal's picture, for the public avatar route: who it is drawn for is
 * not checked, because a picture says no more than the name it is drawn
 * beside, and every surface that shows that name has already decided the
 * viewer may see it. Null when the principal does not exist or has none.
 */
export function getAvatar(db: Db, id: string): { sha256: string; type: string } | null {
	const row = db
		.select({ sha256: principals.avatarSha256, type: principals.avatarType })
		.from(principals)
		.where(eq(principals.id, id))
		.get();
	if (!row?.sha256 || !row.type) return null;
	return { sha256: row.sha256, type: row.type };
}

export function getPrincipal(db: Db, id: string): Actor {
	const row = db.select().from(principals).where(eq(principals.id, id)).get();
	if (!row) throw new NotFoundError('principal');
	return row;
}

/** The instance is a trusted workspace: the directory is visible to everyone signed in. */
export function listPrincipals(db: Db): Actor[] {
	return db.select().from(principals).all();
}

/**
 * Just the named principals, for anonymous page payloads, which must resolve
 * the names actually referenced (authors, assignees, feed actors) without
 * shipping the instance's whole user directory to the internet.
 */
export function listPrincipalsById(db: Db, ids: string[]): Actor[] {
	const unique = [...new Set(ids)];
	if (!unique.length) return [];
	return db.select().from(principals).where(inArray(principals.id, unique)).all();
}

/**
 * Linking, direction 2: attach an OIDC identity to the logged-in principal
 * (a local account connecting Authentik). Explicit-only: identities are
 * never matched by email, which is unverified. Unlike ensureHumanFromOidc,
 * this does not overwrite the profile: the account already has an identity;
 * the IdP's email only fills a blank.
 */
export function linkOidcSubject(
	db: Db,
	actor: Actor,
	args: { subject: string; email: string }
): Actor {
	if (actor.kind !== 'human') throw new ValidationError('agents cannot link an OIDC identity');
	if (actor.oidcSubject === args.subject) return actor;
	if (actor.oidcSubject) {
		throw new ValidationError('a different OIDC identity is already linked to this account');
	}
	const claimed = db
		.select({ id: principals.id })
		.from(principals)
		.where(eq(principals.oidcSubject, args.subject))
		.get();
	if (claimed) throw new ConflictError('this OIDC identity already belongs to another account');
	return db
		.update(principals)
		.set({ oidcSubject: args.subject, ...(actor.email ? {} : { email: args.email || null }) })
		.where(eq(principals.id, actor.id))
		.returning()
		.get()!;
}

/** Unlink OIDC. Guarded: the account must keep at least one way in. */
export function unlinkOidcSubject(db: Db, actor: Actor): Actor {
	if (!actor.oidcSubject) throw new ValidationError('no OIDC identity is linked to this account');
	const creds = db
		.select({ principalId: localCredentials.principalId })
		.from(localCredentials)
		.where(eq(localCredentials.principalId, actor.id))
		.get();
	if (!creds && !actor.externalUserId) {
		throw new ValidationError('cannot remove the only sign-in method; set up a password first');
	}
	return db
		.update(principals)
		.set({ oidcSubject: null })
		.where(eq(principals.id, actor.id))
		.returning()
		.get()!;
}
