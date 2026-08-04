import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { linkDoc, unlinkDoc } from '$lib/server/services/links';

export const PUT = api((event) => {
	linkDoc(db, actorOf(event), { cardId: event.params.id!, docId: event.params.docId! });
});

export const DELETE = api((event) => {
	unlinkDoc(db, actorOf(event), { cardId: event.params.id!, docId: event.params.docId! });
});
