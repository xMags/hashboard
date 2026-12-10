import { db } from '$lib/server/db';
import { revokeSessionByToken, SESSION_COOKIE } from '$lib/server/services/sessions';
import { redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// POST so cross-origin links can't log the user out (SvelteKit blocks
// cross-origin form submissions by default).
export const POST: RequestHandler = ({ cookies }) => {
	const token = cookies.get(SESSION_COOKIE);
	if (token) revokeSessionByToken(db, token);
	cookies.delete(SESSION_COOKIE, { path: '/' });
	redirect(303, '/auth/login');
};
