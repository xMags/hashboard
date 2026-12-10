import { addonFailureText, signInAddon } from '$lib/server/auth/addon';
import { localAuthEnabled } from '$lib/server/auth/local';
import { oidcConfigured, oidcIssuerHost, safeRedirect } from '$lib/server/auth/oidc';
import { db } from '$lib/server/db';
import { localAuthStatus } from '$lib/server/services/local-auth';
import { redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

/**
 * The sign-in page.
 *
 * Built as a container rather than a button: it renders whichever methods this
 * instance actually has. An OIDC-only deployment shows one button; a
 * password-only one shows the form; a fresh instance with neither shows the
 * bootstrap registration that creates the first superadmin.
 *
 * Deliberately for humans only. The hooks gate never redirects a machine here —
 * an unauthenticated API or MCP request gets a plain 401, because a 303 to an
 * IdP is a useful answer for a browser and a useless one for curl.
 */
export const load: PageServerLoad = ({ locals, url }) => {
	const redirectTo = safeRedirect(url.searchParams.get('redirectTo'));

	// Already signed in: there is nothing to do here.
	if (locals.actor) redirect(303, redirectTo);

	const status = localAuthStatus(db);
	// With passwords switched off the form never renders, but `bootstrap` still
	// matters: the first delegated sign-in is the one that becomes administrator.
	const local = localAuthEnabled()
		? status
		: {
				loginAvailable: false,
				registrationOpen: false,
				inviteRequired: false,
				bootstrap: status.bootstrap
			};
	const error = url.searchParams.get('error');
	const addon = signInAddon();

	return {
		redirectTo,
		oidc: oidcConfigured() ? { issuerHost: oidcIssuerHost() } : null,
		// Only what the page draws; the add-on's client code stays on the server.
		addon: addon
			? {
					id: addon.id,
					label: addon.label,
					pendingLabel: addon.pendingLabel,
					logo: addon.logo ?? null,
					caption: addon.caption ?? null,
					note: addon.note ?? null
				}
			: null,
		local,
		// `expired` and `error` are independent axes — the same failure has to
		// read correctly whether or not the local form is present.
		expired: url.searchParams.get('expired') === '1',
		failed: error === 'oidc',
		// The reason arrives in the URL, so only known values map to their own text.
		addonFailure:
			error === 'addon' ? addonFailureText(addon, url.searchParams.get('reason')) : null,
		// Set when you reset your OWN password from the admin page: the sign-out
		// that follows is a consequence, not a fault, and saying so is the
		// difference between a confirmation and an unexplained ejection.
		reset: url.searchParams.get('reset') === '1'
	};
};
