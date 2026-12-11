import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { ValidationError } from '$lib/server/errors';
import { removeAgentAvatar, setAgentAvatar } from '$lib/server/services/principals';

// The raw image as the body, like attachment uploads (and for the same forced
// reason: a form content type never reaches a route). No ?filename=: the type
// is sniffed from the bytes, so there is no name to believe.
export const PUT = api(async (event) => {
	const bytes = new Uint8Array(await event.request.arrayBuffer());
	if (bytes.byteLength === 0) throw new ValidationError('the request body is empty');
	return setAgentAvatar(db, actorOf(event), event.params.id!, bytes);
});

export const DELETE = api((event) => removeAgentAvatar(db, actorOf(event), event.params.id!));
