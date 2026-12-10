import { Login } from '$lib/server/api-schemas';
import { api, readBody } from '$lib/server/api';
import { assertLocalAuthEnabled } from '$lib/server/auth/local';
import { setSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { ForbiddenError } from '$lib/server/errors';
import { RateLimiter } from '$lib/server/rate-limit';
import { verifyLocalLogin } from '$lib/server/services/local-auth';
import { createSession } from '$lib/server/services/sessions';
import { json } from '@sveltejs/kit';

// Open to the internet (exempted in hooks.server.ts). Keyed by username+IP so
// an attacker can't lock a user out from one address, and a success clears the
// window so honest retries never accrue.
const limiter = new RateLimiter(10, 15 * 60 * 1000);

export const POST = api(async (event) => {
	assertLocalAuthEnabled();
	const body = await readBody(event, Login);
	let ip = 'unknown';
	try {
		ip = event.getClientAddress();
	} catch {
		// no socket address in this environment; the shared bucket still limits
	}
	const key = `${body.username.trim().toLowerCase()}@${ip}`;
	if (!limiter.consume(key)) {
		return json({ error: 'too many attempts; try again later' }, { status: 429 });
	}
	const actor = verifyLocalLogin(db, body);
	// One generic message for unknown user and wrong password alike.
	if (!actor) throw new ForbiddenError('invalid username or password');
	limiter.reset(key);
	const { raw } = createSession(db, actor);
	setSessionCookie(event.cookies, raw);
	return actor;
});
