import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { cardFeed } from '$lib/server/services/activity';
import { getCard } from '$lib/server/services/cards';

export const GET = api((event) => {
	const id = event.params.id!;
	getCard(db, actorOf(event), id); // feed reads are raw; access asserted here
	const limit = Number(event.url.searchParams.get('limit') ?? 50);
	return cardFeed(db, id, Number.isFinite(limit) ? limit : 50);
});
