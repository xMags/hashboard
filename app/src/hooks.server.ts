import { GUEST_PRINCIPAL_ID } from '$lib/constants';
import { anonymousAllowed } from '$lib/server/anonymous';
import { db } from '$lib/server/db';
import { NotFoundError } from '$lib/server/errors';
import {
	matchResource,
	renderRendition,
	variesByAccept,
	wantedRendition
} from '$lib/server/renditions/negotiate';
import { authenticate } from '$lib/server/services/auth';
import { getPrincipal } from '$lib/server/services/principals';
import { SESSION_COOKIE } from '$lib/server/services/sessions';
import { json, redirect, type Handle } from '@sveltejs/kit';

// Paths that answer without an actor regardless of what they name. Resource
// URLs are additionally reachable anonymously per lib/server/anonymous.ts:
// the canonical URL is the share link for link-read/link-write/public items,
// and the services decide per visibility mode (anonymous requests run as the
// Guest principal). The docs trio leaks schema, never data; local
// login/register are credential exchanges (rate-limited in their handlers),
// logout stays authenticated. `/` is the marketing landing: static copy only.
function isOpen(path: string): boolean {
	return (
		path === '/' ||
		path.startsWith('/auth/') ||
		path === '/api/v1/auth/login' ||
		path === '/api/v1/auth/register' ||
		path === '/api/v1/health' ||
		path === '/api/v1/openapi.json' ||
		path === '/api/docs' ||
		path === '/llms.txt'
	);
}

// Theme lives on <html> so the correct ground is painted by the SERVER: a
// client-side toggle would flash the wrong background on every navigation.
// The value is whitelisted rather than interpolated: a cookie is client
// input, and these land inside an HTML attribute.
const THEMES = ['dark', 'light'];

function pick(value: string | undefined, allowed: string[]): string {
	return value && allowed.includes(value) ? value : allowed[0];
}

function isMachine(path: string): boolean {
	return path.startsWith('/api/') || path === '/mcp' || path.startsWith('/mcp/');
}

/**
 * Mark a response as depending on `Accept`. Responses SvelteKit hands back
 * can carry immutable headers (a fetched or redirected one), so those are
 * copied rather than edited.
 */
function varyByAccept(response: Response): Response {
	try {
		response.headers.append('vary', 'Accept');
		return response;
	} catch {
		const copy = new Response(response.body, response);
		copy.headers.append('vary', 'Accept');
		return copy;
	}
}

// Central seam: authentication, then content negotiation. Resource URLs
// (/boards/:id, /cards/:id, /docs/:id) serve markdown for a `.md` suffix or
// `Accept: text/markdown`, and JSON for `Accept: application/json`; plain
// browser requests fall through to normal (HTML) routing. See CLAUDE.md.
// Every answer at such a URL says it varies by Accept (`variesByAccept`).
export const handle: Handle = async (input) => {
	const response = await negotiateAndGate(input);
	const { request, url } = input.event;
	return variesByAccept(request.method, url.pathname) ? varyByAccept(response) : response;
};

const negotiateAndGate: Handle = async ({ event, resolve }) => {
	const authorization = event.request.headers.get('authorization');
	const bearer = authorization?.match(/^Bearer\s+(.+)$/i)?.[1] ?? null;
	event.locals.actor = authenticate(db, {
		bearer,
		sessionToken: event.cookies.get(SESSION_COOKIE)
	});

	const path = event.url.pathname;
	const rendition = wantedRendition(path, event.request.headers.get('accept'));
	const resource =
		rendition.kind && event.request.method === 'GET' ? matchResource(rendition.target) : null;

	if (rendition.forced || resource) {
		// Rendition consumers are machines: plain errors, never login redirects.
		// Anonymous requests render as Guest: link-shared resources answer, and
		// everything else stays a plain 401 ("present credentials"), which also
		// keeps unauthenticated probes from distinguishing missing from private.
		if (!resource) {
			if (!event.locals.actor) return new Response('unauthorized', { status: 401 });
			return new Response('no such rendition', { status: 404 });
		}
		const actor = event.locals.actor ?? getPrincipal(db, GUEST_PRINCIPAL_ID);
		try {
			return renderRendition(db, actor, resource, rendition.kind!);
		} catch (e) {
			if (e instanceof NotFoundError) {
				if (!event.locals.actor) return new Response('unauthorized', { status: 401 });
				return new Response(e.message, { status: 404 });
			}
			throw e;
		}
	}

	if (!event.locals.actor && !isOpen(path) && !anonymousAllowed(event.request.method, path)) {
		if (isMachine(path)) return json({ error: 'unauthorized' }, { status: 401 });
		redirect(303, `/auth/login?redirectTo=${encodeURIComponent(path + event.url.search)}`);
	}

	const theme = pick(event.cookies.get('hb_theme'), THEMES);
	return resolve(event, {
		transformPageChunk: ({ html }) => html.replace('%hb.theme%', theme)
	});
};
