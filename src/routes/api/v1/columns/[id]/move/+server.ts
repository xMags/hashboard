import { MoveColumn } from '$lib/server/api-schemas';
import { actorOrGuest, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { moveColumn } from '$lib/server/services/columns';

export const POST = api(async (event) =>
	moveColumn(db, actorOrGuest(event), event.params.id!, await readBody(event, MoveColumn))
);
