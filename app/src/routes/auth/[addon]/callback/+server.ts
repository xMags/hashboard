import {
	ADDON_FLOW_COOKIE,
	AddonSignInError,
	addonFor,
	addonRedirectUri,
	type AddonFailure,
	type ExternalIdentity
} from '$lib/server/auth/addon';
import { safeRedirect } from '$lib/server/auth/oidc';
import { setSessionCookie } from '$lib/server/auth/session-cookie';
import { db } from '$lib/server/db';
import { ensureHumanFromExternal } from '$lib/server/services/principals';
import { createSession } from '$lib/server/services/sessions';
import { error, redirect } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

interface Flow {
	addon: string;
	verifier: string;
	state: string;
	redirectTo: string;
}

function readFlow(raw: string | undefined): Flow | null {
	if (!raw) return null;
	try {
		const flow = JSON.parse(raw) as Partial<Flow>;
		if (
			typeof flow.addon !== 'string' ||
			typeof flow.verifier !== 'string' ||
			typeof flow.state !== 'string'
		) {
			return null;
		}
		return {
			addon: flow.addon,
			verifier: flow.verifier,
			state: flow.state,
			redirectTo: typeof flow.redirectTo === 'string' ? flow.redirectTo : ''
		};
	} catch {
		return null;
	}
}

// redirect() works by throwing, so it stays outside every try block.
function failed(reason: AddonFailure): never {
	redirect(303, `/auth/login?error=addon&reason=${reason}`);
}

export const GET: RequestHandler = async ({ params, url, cookies }) => {
	const addon = addonFor(params.addon);
	if (!addon) error(404, 'Not found');

	const flow = readFlow(cookies.get(ADDON_FLOW_COOKIE));
	cookies.delete(ADDON_FLOW_COOKIE, { path: '/auth' });
	// Stale, replayed or forged: nothing was signed in, so it is safe to retry.
	if (!flow || flow.addon !== addon.id || url.searchParams.get('state') !== flow.state) {
		failed('state');
	}
	const code = url.searchParams.get('code');
	if (!code) failed('denied');

	let identity: ExternalIdentity;
	try {
		identity = await addon.exchange({
			code,
			verifier: flow.verifier,
			redirectUri: addonRedirectUri(url.origin, addon)
		});
	} catch (e) {
		if (!(e instanceof AddonSignInError)) throw e;
		console.error(`${addon.name} sign-in failed:`, e.message);
		failed(e.reason);
	}

	const human = ensureHumanFromExternal(db, {
		externalId: identity.id,
		displayName: identity.displayName,
		username: identity.username,
		picture: identity.picture
	});
	const { raw } = createSession(db, human);
	setSessionCookie(cookies, raw);
	redirect(303, safeRedirect(flow.redirectTo));
};
