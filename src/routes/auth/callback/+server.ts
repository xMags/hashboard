import { OIDC_FLOW_COOKIE, oidcConfig, safeRedirect } from '$lib/server/auth/oidc';
import { setSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { ConflictError, ValidationError } from '$lib/server/errors';
import { ensureHumanFromOidc, linkOidcSubject } from '$lib/server/services/principals';
import { createSession } from '$lib/server/services/sessions';
import { redirect } from '@sveltejs/kit';
import * as oidc from 'openid-client';
import type { RequestHandler } from './$types';

export const GET: RequestHandler = async ({ url, cookies, locals }) => {
	const flowRaw = cookies.get(OIDC_FLOW_COOKIE);
	// Stale or replayed callback — nothing was signed in, so it is safe to retry.
	if (!flowRaw) redirect(303, '/auth/login?error=oidc');
	const flow = JSON.parse(flowRaw) as {
		verifier: string;
		state: string;
		nonce: string;
		link?: boolean;
		redirectTo: string;
	};
	cookies.delete(OIDC_FLOW_COOKIE, { path: '/auth' });

	let claims: oidc.IDToken;
	try {
		const config = await oidcConfig();
		const tokens = await oidc.authorizationCodeGrant(config, url, {
			pkceCodeVerifier: flow.verifier,
			expectedState: flow.state,
			expectedNonce: flow.nonce
		});
		claims = tokens.claims()!;
	} catch (e) {
		console.error('OIDC callback failed:', e);
		redirect(303, '/auth/login?error=oidc');
	}

	const email = typeof claims.email === 'string' ? claims.email : '';

	// Link flow: attach the subject to the already-authenticated principal —
	// no provisioning, no new session. Service errors become a query param the
	// (future) account page renders; redirect() must stay outside the try, it
	// works by throwing.
	if (flow.link && locals.actor?.kind === 'human') {
		let errorParam: string | null = null;
		try {
			linkOidcSubject(db, locals.actor, { subject: claims.sub, email });
		} catch (e) {
			if (e instanceof ConflictError) errorParam = 'oidc-already-claimed';
			else if (e instanceof ValidationError) errorParam = 'oidc-link-invalid';
			else throw e;
		}
		redirect(303, errorParam ? `/?error=${errorParam}` : safeRedirect(flow.redirectTo));
	}

	const human = ensureHumanFromOidc(db, {
		subject: claims.sub,
		email,
		displayName:
			(typeof claims.name === 'string' && claims.name) ||
			(typeof claims.preferred_username === 'string' && claims.preferred_username) ||
			claims.sub
	});
	const { raw } = createSession(db, human);
	setSessionCookie(cookies, raw);
	redirect(303, safeRedirect(flow.redirectTo));
};
