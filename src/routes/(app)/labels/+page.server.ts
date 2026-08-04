import { db } from '$lib/server/db';
import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import { listLabels } from '$lib/server/services/labels';
import { labelView } from '$lib/server/views';
import { cardLabels } from '$lib/server/db/schema';
import { sql } from 'drizzle-orm';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	actorOrRedirect(locals);

	// Usage counts are instance-wide and unfiltered by visibility on purpose:
	// this is "is this label in use before I delete it", not a way to read
	// anyone's cards. It reveals a number, never a title.
	const counts = new Map(
		db
			.select({ labelId: cardLabels.labelId, n: sql<number>`count(*)` })
			.from(cardLabels)
			.groupBy(cardLabels.labelId)
			.all()
			.map((row) => [row.labelId, row.n])
	);

	return {
		crumbs: [{ label: 'Labels' }] satisfies Crumb[],
		labels: listLabels(db).map((label) => ({
			...labelView(label),
			usageCount: counts.get(label.id) ?? 0
		}))
	};
};
