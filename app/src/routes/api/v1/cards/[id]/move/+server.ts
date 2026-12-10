import { MoveCard } from '$lib/server/api-schemas';
import { actorOrGuest, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { moveCard } from '$lib/server/services/cards';

export const POST = api(async (event) =>
	moveCard(db, actorOrGuest(event), event.params.id!, await readBody(event, MoveCard))
);
