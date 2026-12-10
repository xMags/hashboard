import { ChangePassword } from '$lib/server/api-schemas';
import { actorOf, api, readBody } from '$lib/server/api';
import { setSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { changeOwnPassword } from '$lib/server/services/local-auth';
import { createSession, SESSION_COOKIE } from '$lib/server/services/sessions';

// Changing the password logs out every session; a cookie-authed caller gets a
// fresh one so the change doesn't kick them out mid-request.
export const POST = api(async (event) => {
	const actor = actorOf(event);
	changeOwnPassword(db, actor, await readBody(event, ChangePassword));
	if (event.cookies.get(SESSION_COOKIE)) {
		const { raw } = createSession(db, actor);
		setSessionCookie(event.cookies, raw);
	}
	return { ok: true };
});
