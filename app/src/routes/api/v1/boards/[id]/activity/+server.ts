import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { boardFeed } from '$lib/server/services/activity';
import { getBoard } from '$lib/server/services/boards';

export const GET = api((event) => {
	const id = event.params.id!;
	getBoard(db, actorOf(event), id); // feed reads are raw; access asserted here
	const limit = Number(event.url.searchParams.get('limit') ?? 50);
	return boardFeed(db, id, Number.isFinite(limit) ? limit : 50);
});
