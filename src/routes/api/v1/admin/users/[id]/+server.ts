import { SetUserRole } from '$lib/server/api-schemas';
import { actorOf, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { setRole } from '$lib/server/services/admin';

export const PATCH = api(async (event) =>
	setRole(db, actorOf(event), {
		principalId: event.params.id!,
		role: (await readBody(event, SetUserRole)).role
	})
);
