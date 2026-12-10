import { dev } from '$app/environment';
import {
	ADDON_FLOW_COOKIE,
	addonFor,
	addonRedirectUri,
	createPkcePair,
	randomState
} from '$lib/server/auth/addon';
import { safeRedirect } from '$lib/server/auth/oidc';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

/** Starts the sign-in add-on's round trip; the callback finishes it. See auth/addon.ts. */
export const GET: RequestHandler = ({ params, url, cookies }) => {
	const addon = addonFor(params.addon);
	if (!addon) error(404, 'Not found');

	const { verifier, challenge } = createPkcePair();
	const state = randomState();
	cookies.set(
		ADDON_FLOW_COOKIE,
		JSON.stringify({
			addon: addon.id,
			verifier,
			state,
			redirectTo: safeRedirect(url.searchParams.get('redirectTo'))
		}),
		{ path: '/auth', httpOnly: true, sameSite: 'lax', secure: !dev, maxAge: 600 }
	);
	redirect(
		303,
		addon.authorizeUrl({ redirectUri: addonRedirectUri(url.origin, addon), state, challenge })
	);
};
