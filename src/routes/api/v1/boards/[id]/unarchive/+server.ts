import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { unarchiveBoard } from '$lib/server/services/boards';

export const POST = api((event) => unarchiveBoard(db, actorOf(event), event.params.id!));
