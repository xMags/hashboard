import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listCardDocs } from '$lib/server/services/links';

export const GET = api((event) => listCardDocs(db, actorOf(event), event.params.id!));
