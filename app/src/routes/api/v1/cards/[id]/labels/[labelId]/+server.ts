import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { addLabelToCard, removeLabelFromCard } from '$lib/server/services/cards';

export const PUT = api((event) => {
	addLabelToCard(db, actorOf(event), event.params.id!, event.params.labelId!);
});

export const DELETE = api((event) => {
	removeLabelFromCard(db, actorOf(event), event.params.id!, event.params.labelId!);
});
