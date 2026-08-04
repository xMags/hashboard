import { actorOf, actorOrGuest, api, created, readUpload } from '$lib/server/api';
import { db } from '$lib/server/db';
import { addAttachment, listCardAttachments } from '$lib/server/services/attachments';

export const GET = api((event) => listCardAttachments(db, actorOf(event), event.params.id!));

// Uploading is a write on the card; link-write cards accept Guest uploads,
// under the smaller anonymous ceiling and the per-IP limiter in readUpload.
// The body is raw bytes, not a form — see readUpload for why that is forced.
export const POST = api(async (event) => {
	const actor = actorOrGuest(event);
	const { filename, bytes } = await readUpload(event, actor);
	return created(addAttachment(db, actor, { cardId: event.params.id!, filename, bytes }));
});
