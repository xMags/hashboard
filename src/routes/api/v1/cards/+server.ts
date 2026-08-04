import { CreateCard } from '$lib/server/api-schemas';
import { actorOrGuest, api, created, parseDate, readBody } from '$lib/server/api';
import { db } from '$lib/server/db';
import { createCard } from '$lib/server/services/cards';

// Without columnId the card is loose (no board) — it lives at its own URL.
// Anonymous (Guest) creation is service-gated: writable column required,
// visibility forced private.
export const POST = api(async (event) => {
	const body = await readBody(event, CreateCard);
	return created(
		createCard(db, actorOrGuest(event), {
			title: body.title,
			columnId: body.columnId,
			visibility: body.visibility,
			dueAt: parseDate(body.dueAt) ?? undefined,
			content: body.content
		})
	);
});
