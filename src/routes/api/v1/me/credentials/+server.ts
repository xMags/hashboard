import { SetupCredentials } from '$lib/server/api-schemas';
import { actorOf, api, created, readBody } from '$lib/server/api';
import { assertLocalAuthEnabled } from '$lib/server/auth/local';
import { db } from '$lib/server/db';
import { removeLocalCredentials, setupLocalCredentials } from '$lib/server/services/local-auth';

/** Link a local login to the authenticated account (typically OIDC-provisioned). */
export const POST = api(async (event) => {
	assertLocalAuthEnabled();
	const actor = actorOf(event);
	setupLocalCredentials(db, actor, await readBody(event, SetupCredentials));
	return created({ ok: true });
});

/** Unlink the local login; refused unless an OIDC identity remains. */
export const DELETE = api((event) => {
	removeLocalCredentials(db, actorOf(event));
	return { ok: true };
});
