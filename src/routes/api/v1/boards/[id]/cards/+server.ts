import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listBoardCards } from '$lib/server/services/cards';

export const GET = api((event) => listBoardCards(db, actorOf(event), event.params.id!));
