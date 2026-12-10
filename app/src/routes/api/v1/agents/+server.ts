import { CreateAgent } from '$lib/server/api-schemas';
import { actorOf, api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createAgent } from '$lib/server/services/principals';

export const POST = api(async (event) => {
	const body = await readBody(event, CreateAgent);
	return created(createAgent(db, actorOf(event), body));
});
