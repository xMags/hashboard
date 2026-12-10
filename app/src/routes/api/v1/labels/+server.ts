import { CreateLabel } from '$lib/server/api-schemas';
import { api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createLabel, listLabels } from '$lib/server/services/labels';

export const GET = api(() => listLabels(db));

export const POST = api(async (event) =>
	created(createLabel(db, await readBody(event, CreateLabel)))
);
