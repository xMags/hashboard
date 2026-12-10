import { CreateDoc } from '$lib/server/api-schemas';
import { actorOf, api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createDoc, listDocs } from '$lib/server/services/docs';

export const GET = api((event) => {
	const boardId = event.url.searchParams.get('boardId') ?? undefined;
	return listDocs(db, actorOf(event), { boardId });
});

export const POST = api(async (event) =>
	created(createDoc(db, actorOf(event), await readBody(event, CreateDoc)))
);
