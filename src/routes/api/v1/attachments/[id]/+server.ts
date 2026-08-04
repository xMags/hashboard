import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { deleteAttachment } from '$lib/server/services/attachments';

// Not on the anonymous allowlist: Guest's household is empty, so it is never
// the uploader and never administers a subject — every anonymous delete would
// be a 403 anyway, and keeping it behind the gate fails closed.
export const DELETE = api((event) => {
	deleteAttachment(db, actorOf(event), event.params.id!);
});
