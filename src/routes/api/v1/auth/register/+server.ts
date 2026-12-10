import { Register } from '$lib/server/api-schemas';
import { api, created, readBody } from '$lib/server/api';
import { assertLocalAuthEnabled } from '$lib/server/auth/local';
import { setSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { RateLimiter } from '$lib/server/rate-limit';
import { registerLocal } from '$lib/server/services/local-auth';
import { createSession } from '$lib/server/services/sessions';
import { json } from '@sveltejs/kit';

// Open to the internet (exempted in hooks.server.ts), hence the limiter —
// keyed by IP alone, since the username differs on every probing attempt.
const limiter = new RateLimiter(10, 15 * 60 * 1000);

export const POST = api(async (event) => {
	assertLocalAuthEnabled();
	let ip = 'unknown';
	try {
		ip = event.getClientAddress();
	} catch {
		// no socket address in this environment; the shared bucket still limits
	}
	if (!limiter.consume(ip)) {
		return json({ error: 'too many attempts; try again later' }, { status: 429 });
	}
	const body = await readBody(event, Register);
	const actor = registerLocal(db, body);
	const { raw } = createSession(db, actor);
	setSessionCookie(event.cookies, raw);
	return created(actor);
});
