import { CreateInvite } from '$lib/server/api-schemas';
import { actorOf, api, created, parseDate, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createInvite, listInvites } from '$lib/server/services/invites';

export const GET = api((event) => listInvites(db, actorOf(event)));

/** The response's `code` is the only time the raw invite code exists — store it. */
export const POST = api(async (event) => {
	const body = await readBody(event, CreateInvite);
	const { raw, invite } = createInvite(db, actorOf(event), {
		expiresAt: parseDate(body.expiresAt)
	});
	return created({ code: raw, invite });
});
