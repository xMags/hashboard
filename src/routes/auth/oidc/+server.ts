import { dev } from '$app/environment';
import { OIDC_FLOW_COOKIE, oidcConfig, safeRedirect } from '$lib/server/auth/oidc';
import { redirect } from '@sveltejs/kit';
import * as oidc from 'openid-client';
import type { RequestHandler } from './$types';

// Starts the OIDC round trip. This used to live at /auth/login, which is now
// the sign-in PAGE — a route that redirected straight to the IdP left no
// surface for local credentials, an expiry notice or a failure message.
export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	const config = await oidcConfig();
	const verifier = oidc.randomPKCECodeVerifier();
	const state = oidc.randomState();
	const nonce = oidc.randomNonce();
	// ?link=1 from an authenticated human turns the flow into account linking:
	// the callback attaches the OIDC subject to the CURRENT principal instead
	// of provisioning/logging-in. Link intent lives in the flow cookie, so it
	// can't be injected into someone else's round-trip.
	const link = url.searchParams.get('link') === '1' && locals.actor?.kind === 'human';
	cookies.set(
		OIDC_FLOW_COOKIE,
		JSON.stringify({
			verifier,
			state,
			nonce,
			link,
			redirectTo: safeRedirect(url.searchParams.get('redirectTo'))
		}),
		{ path: '/auth', httpOnly: true, sameSite: 'lax', secure: !dev, maxAge: 600 }
	);
	const authUrl = oidc.buildAuthorizationUrl(config, {
		redirect_uri: `${url.origin}/auth/callback`,
		scope: 'openid profile email',
		state,
		nonce,
		code_challenge: await oidc.calculatePKCECodeChallenge(verifier),
		code_challenge_method: 'S256'
	});
	redirect(303, authUrl.href);
};
