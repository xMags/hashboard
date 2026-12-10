import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { assignCard, unassignCard } from '$lib/server/services/cards';

export const PUT = api((event) => {
	assignCard(db, actorOf(event), event.params.id!, event.params.principalId!);
});

export const DELETE = api((event) => {
	unassignCard(db, actorOf(event), event.params.id!, event.params.principalId!);
});
