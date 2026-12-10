import { CreateBoard } from '$lib/server/api-schemas';
import { actorOf, api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createBoard, listArchivedBoards, listBoards } from '$lib/server/services/boards';

export const GET = api((event) =>
	event.url.searchParams.get('archived') === 'true'
		? listArchivedBoards(db, actorOf(event))
		: listBoards(db, actorOf(event))
);

export const POST = api(async (event) =>
	created(createBoard(db, actorOf(event), await readBody(event, CreateBoard)))
);
