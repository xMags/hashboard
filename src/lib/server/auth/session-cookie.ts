import { dev } from '$app/environment';
import { SESSION_COOKIE, SESSION_TTL_MS } from '$lib/server/services/sessions';
import type { Cookies } from '@sveltejs/kit';

// One place for the session cookie's attributes — set by the OIDC callback
// and the local login/register endpoints alike.

export function setSessionCookie(cookies: Cookies, raw: string): void {
	cookies.set(SESSION_COOKIE, raw, {
		path: '/',
		httpOnly: true,
		sameSite: 'lax',
		secure: !dev,
		maxAge: SESSION_TTL_MS / 1000
	});
}

export function clearSessionCookie(cookies: Cookies): void {
	cookies.delete(SESSION_COOKIE, { path: '/' });
}
