import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { docFeed } from '$lib/server/services/activity';
import { getDoc } from '$lib/server/services/docs';

export const GET = api((event) => {
	const id = event.params.id!;
	getDoc(db, actorOf(event), id); // feed reads are raw; access asserted here
	const limit = Number(event.url.searchParams.get('limit') ?? 50);
	return docFeed(db, id, Number.isFinite(limit) ? limit : 50);
});
