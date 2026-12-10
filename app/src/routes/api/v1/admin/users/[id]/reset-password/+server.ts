import { ResetUserPassword } from '$lib/server/api-schemas';
import { actorOf, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { resetUserPassword } from '$lib/server/services/admin';

export const POST = api(async (event) => {
	resetUserPassword(db, actorOf(event), {
		principalId: event.params.id!,
		newPassword: (await readBody(event, ResetUserPassword)).newPassword
	});
	return { ok: true };
});
