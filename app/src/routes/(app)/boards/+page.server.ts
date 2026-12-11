import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

/**
 * Every board the actor can see. The list itself is the layout's rail data
 * (`listBoards`, already loaded on every page), so this load adds nothing
 * but the crumb and the signed-in guard.
 */
export const load: PageServerLoad = ({ locals }) => {
	actorOrRedirect(locals);
	return { crumbs: [{ label: 'Boards' }] satisfies Crumb[] };
};
