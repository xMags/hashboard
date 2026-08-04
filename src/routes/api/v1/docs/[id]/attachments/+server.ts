import { actorOf, actorOrGuest, api, created, readUpload } from '$lib/server/api';
import { db } from '$lib/server/db';
import { addAttachment, listDocAttachments } from '$lib/server/services/attachments';

export const GET = api((event) => listDocAttachments(db, actorOf(event), event.params.id!));

// Standalone docs only — the service refuses a card description, whose files
// belong to the card itself.
export const POST = api(async (event) => {
	const actor = actorOrGuest(event);
	const { filename, bytes } = await readUpload(event, actor);
	return created(addAttachment(db, actor, { docId: event.params.id!, filename, bytes }));
});
