import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { unarchiveColumn } from '$lib/server/services/columns';

export const POST = api((event) => unarchiveColumn(db, actorOf(event), event.params.id!));
