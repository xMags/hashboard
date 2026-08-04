import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { revokeToken } from '$lib/server/services/tokens';

export const DELETE = api((event) => {
	revokeToken(db, actorOf(event), event.params.id!);
});
