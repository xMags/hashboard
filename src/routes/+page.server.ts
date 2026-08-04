import type { PageServerLoad } from './$types';

/**
 * The landing page is the instance's public face and the one page in the app
 * that answers without an actor (see `isOpen` in hooks.server.ts). It holds
 * static copy only — no boards, no counts, nothing that would leak what is
 * inside the instance to someone who has not signed in.
 *
 * Knowing whether the visitor is already signed in changes only the call to
 * action: "Sign in" for a stranger, "Open hashboard" for someone who is
 * already in.
 */
export const load: PageServerLoad = ({ locals }) => {
	return { signedIn: Boolean(locals.actor) };
};
