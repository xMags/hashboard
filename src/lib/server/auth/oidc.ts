import { env } from '$env/dynamic/private';
import * as oidc from 'openid-client';

// Discovery hits the issuer's /.well-known once per process, then is cached.
let configPromise: Promise<oidc.Configuration> | null = null;

function required(name: 'OIDC_ISSUER' | 'OIDC_CLIENT_ID' | 'OIDC_CLIENT_SECRET'): string {
	const value = env[name];
	if (!value) throw new Error(`${name} is not set`);
	return value;
}

/**
 * Whether this instance has an IdP at all.
 *
 * Checks the environment only — no discovery request. The sign-in page needs
 * this on every render, and a page load must not block on a round trip to the
 * IdP just to decide whether to draw a button.
 */
export function oidcConfigured(): boolean {
	return Boolean(env.OIDC_ISSUER && env.OIDC_CLIENT_ID && env.OIDC_CLIENT_SECRET);
}

/**
 * The IdP's hostname, for the caption under the sign-in button.
 *
 * "Continue with SSO" tells you nothing when the thing you remember is
 * Authentik at a particular address, so the page names where it is sending you.
 */
export function oidcIssuerHost(): string | null {
	if (!env.OIDC_ISSUER) return null;
	try {
		return new URL(env.OIDC_ISSUER).host;
	} catch {
		return null;
	}
}

export function oidcConfig(): Promise<oidc.Configuration> {
	configPromise ??= oidc.discovery(
		new URL(required('OIDC_ISSUER')),
		required('OIDC_CLIENT_ID'),
		required('OIDC_CLIENT_SECRET')
	);
	return configPromise;
}

/** State/PKCE/nonce for one login attempt, kept in a short-lived cookie. */
export const OIDC_FLOW_COOKIE = 'hb_oidc';

/**
 * Only same-origin path redirects survive the login round-trip.
 *
 * The fallback is the overview, not `/`: every caller is asking "where does
 * this person go now that they are signed in", and `/` is the public landing
 * page. Sending someone who just authenticated to marketing copy is a dead end.
 */
export function safeRedirect(target: string | null): string {
	if (target && target.startsWith('/') && !target.startsWith('//')) return target;
	return '/overview';
}
