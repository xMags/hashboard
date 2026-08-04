import { PatchCard } from '$lib/server/api-schemas';
import { actorOrGuest, api, parseDate, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import {
	getCardWithDoc,
	listAssignees,
	listCardLabels,
	updateCard
} from '$lib/server/services/cards';
import { listCardAttachments } from '$lib/server/services/attachments';
import { listCardDocs } from '$lib/server/services/links';

/**
 * The whole card in one read: card, its doc, assignees, labels, linked docs,
 * attachments. Link-shareable: anonymous runs as Guest.
 *
 * This shape is duplicated by the card's JSON rendition in
 * renditions/negotiate.ts — the two must stay identical, so a field added here
 * gets added there in the same change.
 */
export const GET = api((event) => {
	const actor = actorOrGuest(event);
	const id = event.params.id!;
	const { card, doc } = getCardWithDoc(db, actor, id);
	return {
		card,
		doc,
		assignees: listAssignees(db, actor, id),
		labelIds: listCardLabels(db, actor, id),
		linkedDocs: listCardDocs(db, actor, id),
		attachments: listCardAttachments(db, actor, id)
	};
});

export const PATCH = api(async (event) => {
	const body = await readBody(event, PatchCard);
	return updateCard(db, actorOrGuest(event), event.params.id!, {
		title: body.title,
		dueAt: parseDate(body.dueAt),
		visibility: body.visibility
	});
});
