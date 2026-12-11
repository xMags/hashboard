import { createHash, randomBytes } from 'node:crypto';

/**
 * Sign-in add-on: one optional, instance-specific sign-in method that lives
 * outside the repository.
 *
 * Some deployments sign people in through a service of their own whose
 * protocol is not OIDC (a confidential-client code exchange with PKCE, say).
 * Its client code, settings and branding belong to that deployment, not to
 * hashboard, so it is kept in the git-ignored `src/local/` folder and found
 * here at build time. Without that folder the app simply has no add-on: the
 * sign-in page offers OIDC and passwords as usual.
 *
 * The contract: `src/local/sign-in.server.ts` exports
 * `createSignInAddon(): SignInAddon | null` (null when the add-on is not
 * configured, which hides it). The add-on owns its protocol and decides who
 * is admitted; hashboard owns the flow state, the routes
 * (`/auth/<id>` starts, `/auth/<id>/callback` finishes), the account record
 * (`principals.external_user_id`) and the session.
 */

/**
 * Why a sign-in did not finish. The sign-in page turns each into a sentence;
 * nothing more specific than this ever reaches the browser.
 */
export const ADDON_FAILURES = [
	'state', // stale, replayed or forged callback
	'denied', // the service sent no code back
	'unavailable', // the service could not be reached or failed
	'rejected', // the code or the client credentials were refused
	'account', // the account is disabled on the service
	'not_allowed' // the account is not admitted to this instance
] as const;
export type AddonFailure = (typeof ADDON_FAILURES)[number];

export function isAddonFailure(value: string | null): value is AddonFailure {
	return (ADDON_FAILURES as readonly (string | null)[]).includes(value);
}

export class AddonSignInError extends Error {
	constructor(
		readonly reason: AddonFailure,
		detail?: string
	) {
		super(detail ?? reason);
		this.name = 'AddonSignInError';
	}
}

/**
 * The account the service vouched for. `id` is its stable key there.
 *
 * The profile fields are copied at every sign-in, so the service stays their
 * authority. Each optional one distinguishes "not shared" (undefined: leave
 * what hashboard has) from "the account has none" (null: clear it).
 */
export interface ExternalIdentity {
	id: string;
	displayName: string;
	/** The account's username there, shown as @username on the account's own pages. */
	username?: string | null;
	/** Raw image bytes; hashboard sniffs and size-checks them (see uploads.ts). */
	picture?: Uint8Array | null;
}

export interface FailureText {
	title: string;
	detail: string;
}

export interface SignInAddon {
	/** The route segment: lowercase letters, digits and dashes. */
	id: string;
	/** The service's name, shown in the admin user list. */
	name: string;
	/** The sign-in button, and its text while the browser is leaving. */
	label: string;
	pendingLabel: string;
	/** A small mark for the button, served from `static/local/`. */
	logo?: { src: string; width: number; height: number };
	/** Replaces the host name in the sign-in card's caption. */
	caption?: string;
	/** A line under the sign-in card. */
	note?: string;
	/** Service-specific wording for a failure; null falls back to the generic text. */
	failureText?(reason: AddonFailure): FailureText | null;
	/** Where the browser goes to sign in. */
	authorizeUrl(args: { redirectUri: string; state: string; challenge: string }): string;
	/**
	 * Swaps the one-time code for the account. Throws AddonSignInError on any
	 * failure, including `not_allowed` when the account may not use this
	 * instance (checked at every sign-in, so the service stays the authority).
	 */
	exchange(args: {
		code: string;
		verifier: string;
		redirectUri: string;
	}): Promise<ExternalIdentity>;
}

export interface SignInAddonModule {
	createSignInAddon(): SignInAddon | null;
}

/** Flow state for one sign-in attempt, kept in a short-lived cookie. */
export const ADDON_FLOW_COOKIE = 'hb_signin_addon';

/** Path segments under /auth that belong to built-in routes. */
const RESERVED_IDS = new Set(['login', 'logout', 'oidc', 'callback']);

/** Fails fast at the first sign-in attempt rather than serving a broken route. */
export function checkAddon(addon: SignInAddon): SignInAddon {
	if (!/^[a-z0-9]+(-[a-z0-9]+)*$/.test(addon.id) || RESERVED_IDS.has(addon.id)) {
		throw new Error(`sign-in add-on id "${addon.id}" is not a usable route segment`);
	}
	return addon;
}

// Resolved at build time: an empty record when src/local/ is absent.
const modules = import.meta.glob<SignInAddonModule>('/src/local/sign-in.server.ts', {
	eager: true
});

let loaded: SignInAddon | null | undefined;

/** This instance's add-on, or null when there is none or it is not configured. */
export function signInAddon(): SignInAddon | null {
	if (loaded === undefined) {
		const module = Object.values(modules)[0];
		const addon = module ? module.createSignInAddon() : null;
		loaded = addon ? checkAddon(addon) : null;
	}
	return loaded;
}

/** The add-on answering at `/auth/<id>`, if any. */
export function addonFor(id: string): SignInAddon | null {
	const addon = signInAddon();
	return addon && addon.id === id ? addon : null;
}

/** The return address the service sends the browser back to; registered there per origin. */
export function addonRedirectUri(origin: string, addon: SignInAddon): string {
	return `${origin}/auth/${addon.id}/callback`;
}

/** A PKCE verifier (43 characters of base64url) and its S256 challenge. */
export function createPkcePair(): { verifier: string; challenge: string } {
	const verifier = randomBytes(32).toString('base64url');
	const challenge = createHash('sha256').update(verifier).digest('base64url');
	return { verifier, challenge };
}

export function randomState(): string {
	return randomBytes(24).toString('base64url');
}

/** The generic sentence for a failure, used when the add-on has no wording of its own. */
export function addonFailureText(addon: SignInAddon | null, reason: string | null): FailureText {
	if (addon && isAddonFailure(reason)) {
		const own = addon.failureText?.(reason);
		if (own) return own;
	}
	switch (reason) {
		case 'not_allowed':
			return {
				title: 'This account cannot use this board',
				detail: "Its role on the sign-in service doesn't give access to it."
			};
		case 'account':
			return {
				title: 'This account is unavailable',
				detail: 'It may be disabled on the sign-in service. Check it there, then try again.'
			};
		case 'unavailable':
			return {
				title: "The sign-in service isn't responding",
				detail: 'Nothing was signed in. Try again in a moment.'
			};
		default:
			return {
				title: "Sign-in didn't complete",
				detail: 'Nothing was signed in. This is safe to retry.'
			};
	}
}
