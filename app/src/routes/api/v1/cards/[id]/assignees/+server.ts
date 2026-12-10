import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listAssignees } from '$lib/server/services/cards';

export const GET = api((event) => listAssignees(db, actorOf(event), event.params.id!));
