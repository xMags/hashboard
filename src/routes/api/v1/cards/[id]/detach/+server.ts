import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { detachCard } from '$lib/server/services/cards';

export const POST = api((event) => detachCard(db, actorOf(event), event.params.id!));
