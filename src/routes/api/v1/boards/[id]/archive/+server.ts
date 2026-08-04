import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { archiveBoard } from '$lib/server/services/boards';

export const POST = api((event) => archiveBoard(db, actorOf(event), event.params.id!));
