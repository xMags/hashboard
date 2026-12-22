import { eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { apiTokens, principals } from '../db/schema';
import { ForbiddenError, NotFoundError } from '../errors';
import { generateSecret, hashSecret } from '../secrets';
import { household, type Actor } from './access';

/** A token as anyone may read it back: never the token, nor the hash it is checked against. */
export type ApiToken = Omit<typeof apiTokens.$inferSelect, 'tokenHash'>;

const readableColumns = {
	id: apiTokens.id,
	principalId: apiTokens.principalId,
	name: apiTokens.name,
	createdAt: apiTokens.createdAt,
	lastUsedAt: apiTokens.lastUsedAt,
	expiresAt: apiTokens.expiresAt,
	revokedAt: apiTokens.revokedAt
};

/**
 * Mint a bearer token for a household member (yourself, or an agent you own).
 * The raw token is returned exactly once; only its hash is stored.
 */
export function issueToken(
	db: Db,
	actor: Actor,
	args: { principalId?: string; name: string; expiresAt?: Date }
): { raw: string; token: ApiToken } {
	const principalId = args.principalId ?? actor.id;
	if (!household(db, actor).includes(principalId)) {
		throw new ForbiddenError('cannot issue a token for a principal outside your household');
	}
	const raw = generateSecret('hb_');
	const token = db
		.insert(apiTokens)
		.values({
			principalId,
			name: args.name,
			tokenHash: hashSecret(raw),
			expiresAt: args.expiresAt ?? null
		})
		.returning(readableColumns)
		.get();
	return { raw, token };
}

/** Resolve a bearer token to its principal; null for unknown/revoked/expired. */
export function verifyToken(db: Db, raw: string): Actor | null {
	const token = db
		.select()
		.from(apiTokens)
		.where(eq(apiTokens.tokenHash, hashSecret(raw)))
		.get();
	if (!token) return null;
	if (token.revokedAt) return null;
	if (token.expiresAt && token.expiresAt.getTime() < Date.now()) return null;
	db.update(apiTokens).set({ lastUsedAt: new Date() }).where(eq(apiTokens.id, token.id)).run();
	const principal =
		db.select().from(principals).where(eq(principals.id, token.principalId)).get() ?? null;
	// The deactivation gate. Tokens are the ONLY way an agent acts (sessions are
	// humans-only), so refusing here is what makes "deactivated" mean it. The
	// tokens themselves are left intact and start working again on reactivation.
	if (principal?.disabledAt) return null;
	return principal;
}

export function revokeToken(db: Db, actor: Actor, tokenId: string): void {
	const token = db.select().from(apiTokens).where(eq(apiTokens.id, tokenId)).get();
	if (!token) throw new NotFoundError('token');
	if (!household(db, actor).includes(token.principalId)) {
		throw new ForbiddenError('cannot revoke a token outside your household');
	}
	db.update(apiTokens).set({ revokedAt: new Date() }).where(eq(apiTokens.id, tokenId)).run();
}

export function listTokens(db: Db, actor: Actor): ApiToken[] {
	const unit = household(db, actor);
	return db
		.select(readableColumns)
		.from(apiTokens)
		.all()
		.filter((t) => unit.includes(t.principalId));
}
