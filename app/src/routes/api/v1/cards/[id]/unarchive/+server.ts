import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { unarchiveCard } from '$lib/server/services/cards';

export const POST = api((event) => unarchiveCard(db, actorOf(event), event.params.id!));
