import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { archiveCard } from '$lib/server/services/cards';

export const POST = api((event) => archiveCard(db, actorOf(event), event.params.id!));
