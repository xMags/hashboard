import { PatchDoc, SaveDoc } from '$lib/server/api-schemas';
import { actorOf, actorOrGuest, api, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { deleteDoc, getDoc, saveDoc, setDocVisibility } from '$lib/server/services/docs';

// GET and PUT are link-shareable (anonymous runs as Guest); visibility PATCH
// and DELETE are administer-only and stay behind auth.
export const GET = api((event) => getDoc(db, actorOrGuest(event), event.params.id!));

// Autosave endpoint: stale baseVersion → 409 with the current version.
export const PUT = api(async (event) => {
	const body = await readBody(event, SaveDoc);
	return saveDoc(db, actorOrGuest(event), { id: event.params.id!, ...body });
});

export const PATCH = api(async (event) => {
	const body = await readBody(event, PatchDoc);
	return setDocVisibility(db, actorOf(event), { id: event.params.id!, ...body });
});

export const DELETE = api((event) => {
	deleteDoc(db, actorOf(event), event.params.id!);
});
