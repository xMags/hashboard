import type { Db } from '../db/client';
import type { Actor } from './access';
import { verifySession } from './sessions';
import { verifyToken } from './tokens';

/**
 * Resolve the request's credentials to an actor. A bearer token wins over the
 * session cookie, and an INVALID bearer does not fall back to the cookie — an
 * API call with a bad token must fail, not silently act as the browser user.
 */
export function authenticate(
	db: Db,
	args: { bearer?: string | null; sessionToken?: string | null }
): Actor | null {
	const bearer = args.bearer?.trim();
	if (bearer) return verifyToken(db, bearer);
	if (args.sessionToken) return verifySession(db, args.sessionToken);
	return null;
}
