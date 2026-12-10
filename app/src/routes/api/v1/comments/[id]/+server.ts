import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { deleteComment } from '$lib/server/services/comments';

export const DELETE = api((event) => {
	deleteComment(db, actorOf(event), event.params.id!);
});
