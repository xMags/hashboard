import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { archiveColumn } from '$lib/server/services/columns';

export const POST = api((event) => archiveColumn(db, actorOf(event), event.params.id!));
