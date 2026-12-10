import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listArchivedCards } from '$lib/server/services/cards';
import { listArchivedColumns } from '$lib/server/services/columns';

/** The board's archive: kept out of the main composite so it stays lean. */
export const GET = api((event) => {
	const actor = actorOf(event);
	const id = event.params.id!;
	return {
		columns: listArchivedColumns(db, actor, id),
		cards: listArchivedCards(db, actor, id)
	};
});
