import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listArchivedCards, listLooseCards } from '$lib/server/services/cards';

// The household's loose cards (created by or assigned to it).
// ?archived=true selects the archived loose cards instead — the corner of the
// archive that belongs to no board.
export const GET = api((event) =>
	event.url.searchParams.get('archived') === 'true'
		? listArchivedCards(db, actorOf(event), null)
		: listLooseCards(db, actorOf(event))
);
