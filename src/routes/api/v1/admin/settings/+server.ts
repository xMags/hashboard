import { PatchInstanceSettings } from '$lib/server/api-schemas';
import { actorOf, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { assertInstanceAdmin } from '$lib/server/services/access';
import { getInstanceSettings, updateInstanceSettings } from '$lib/server/services/settings';

export const GET = api((event) => {
	// getInstanceSettings itself is deliberately role-free (registration state
	// is public knowledge); the admin surface still gates its endpoint.
	assertInstanceAdmin(db, actorOf(event));
	return getInstanceSettings(db);
});

export const PATCH = api(async (event) =>
	updateInstanceSettings(db, actorOf(event), await readBody(event, PatchInstanceSettings))
);
