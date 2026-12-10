import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listDocCards } from '$lib/server/services/links';

export const GET = api((event) => listDocCards(db, actorOf(event), event.params.id!));
