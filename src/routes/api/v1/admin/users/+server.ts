import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listUsers } from '$lib/server/services/admin';

export const GET = api((event) => listUsers(db, actorOf(event)));
