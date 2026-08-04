import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { enableAgent } from '$lib/server/services/principals';

export const POST = api((event) => enableAgent(db, actorOf(event), event.params.id!));
