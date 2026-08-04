import { db } from '$lib/server/db';
import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import { search } from '$lib/server/services/search';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals, url }) => {
	const actor = actorOrRedirect(locals);
	const query = url.searchParams.get('q') ?? '';

	return {
		crumbs: [{ label: 'Search' }] satisfies Crumb[],
		results: search(db, actor, query)
	};
};
