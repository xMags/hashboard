import { api } from '$lib/server/api';
import { clearSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { revokeSessionByToken } from '$lib/server/services/sessions';
import { SESSION_COOKIE } from '$lib/server/services/sessions';

// Runs authenticated (not exempted in hooks). JSON twin of POST /auth/logout:
// same revocation, minus the browser redirect. Bearer-authed callers have no
// cookie session to revoke; that's a harmless no-op.
export const POST = api((event) => {
	const token = event.cookies.get(SESSION_COOKIE);
	if (token) revokeSessionByToken(db, token);
	clearSessionCookie(event.cookies);
	return { ok: true };
});
