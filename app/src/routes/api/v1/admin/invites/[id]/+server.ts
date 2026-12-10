import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { deleteInvite } from '$lib/server/services/invites';

export const DELETE = api((event) => {
	deleteInvite(db, actorOf(event), event.params.id!);
	return { ok: true };
});
