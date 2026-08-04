import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listRevisions } from '$lib/server/services/docs';

export const GET = api((event) => listRevisions(db, actorOf(event), event.params.id!));
