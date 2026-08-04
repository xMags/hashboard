import { CreateColumn } from '$lib/server/api-schemas';
import { actorOf, actorOrGuest, api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createColumn, listColumns } from '$lib/server/services/columns';

export const GET = api((event) => listColumns(db, actorOf(event), event.params.id!));

// Link-write boards accept anonymous structure edits (service-gated).
export const POST = api(async (event) => {
	const body = await readBody(event, CreateColumn);
	return created(
		createColumn(db, actorOrGuest(event), { boardId: event.params.id!, name: body.name })
	);
});
