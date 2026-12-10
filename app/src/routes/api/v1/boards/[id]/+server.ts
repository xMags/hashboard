import { PatchBoard } from '$lib/server/api-schemas';
import { actorOrGuest, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { getBoard, updateBoard } from '$lib/server/services/boards';
import { listBoardCards } from '$lib/server/services/cards';
import { listColumns } from '$lib/server/services/columns';

/** The whole board view in one read: board, ordered columns, visible cards. Link-shareable: anonymous runs as Guest. */
export const GET = api((event) => {
	const actor = actorOrGuest(event);
	const id = event.params.id!;
	return {
		board: getBoard(db, actor, id),
		columns: listColumns(db, actor, id),
		cards: listBoardCards(db, actor, id)
	};
});

export const PATCH = api(async (event) =>
	updateBoard(db, actorOrGuest(event), event.params.id!, await readBody(event, PatchBoard))
);
