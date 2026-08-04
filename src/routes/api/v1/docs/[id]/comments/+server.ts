import { CreateComment } from '$lib/server/api-schemas';
import { actorOf, actorOrGuest, api, created, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { addComment, listDocComments } from '$lib/server/services/comments';

export const GET = api((event) => listDocComments(db, actorOf(event), event.params.id!));

// Commenting is a write on the subject; link-write docs accept Guest comments.
export const POST = api(async (event) => {
	const body = await readBody(event, CreateComment);
	return created(addComment(db, actorOrGuest(event), { docId: event.params.id!, body: body.body }));
});
