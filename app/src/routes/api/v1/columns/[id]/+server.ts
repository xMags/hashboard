import { PatchColumn } from '$lib/server/api-schemas';
import { actorOrGuest, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { renameColumn } from '$lib/server/services/columns';

export const PATCH = api(async (event) => {
	const body = await readBody(event, PatchColumn);
	return renameColumn(db, actorOrGuest(event), event.params.id!, body.name);
});
