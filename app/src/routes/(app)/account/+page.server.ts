import type { Crumb } from '$lib/routes';
import { actorOrRedirect } from '$lib/server/guard';
import type { PageServerLoad } from './$types';

/** The phone settings tab for the account; everything it shows comes from the layout. */
export const load: PageServerLoad = ({ locals }) => {
	actorOrRedirect(locals);
	return { crumbs: [{ label: 'Account' }] satisfies Crumb[] };
};
