import { json, type RequestEvent } from '@sveltejs/kit';
import type { ZodType } from 'zod';
import { GUEST_PRINCIPAL_ID } from '../constants';
import { db } from './db';
import {
	ConflictError,
	ForbiddenError,
	NotFoundError,
	RateLimitError,
	ValidationError
} from './errors';
import { RateLimiter } from './rate-limit';
import type { Actor } from './services/access';
import { getPrincipal } from './services/principals';

type AnyRequestEvent = RequestEvent;

/**
 * Wraps an /api handler: the return value is serialized as JSON (or passed
 * through if already a Response), and service errors map onto the HTTP
 * contract — NotFound 404, Forbidden 403, Conflict 409 (+currentVersion),
 * Validation 400, RateLimit 429. Anything else stays a 500.
 */
export function api(handler: (event: AnyRequestEvent) => unknown | Promise<unknown>) {
	return async (event: AnyRequestEvent): Promise<Response> => {
		try {
			const result = await handler(event);
			if (result instanceof Response) return result;
			return json(result ?? { ok: true });
		} catch (e) {
			if (e instanceof NotFoundError) return json({ error: e.message }, { status: 404 });
			if (e instanceof ForbiddenError) return json({ error: e.message }, { status: 403 });
			if (e instanceof ConflictError) {
				return json({ error: e.message, currentVersion: e.currentVersion }, { status: 409 });
			}
			if (e instanceof ValidationError) return json({ error: e.message }, { status: 400 });
			if (e instanceof RateLimitError) return json({ error: e.message }, { status: 429 });
			throw e;
		}
	};
}

/** 201 for successful creates; use as `return created(row)` inside api(). */
export function created(data: unknown): Response {
	return json(data, { status: 201 });
}

/** The hooks gate guarantees an actor on /api routes; this centralizes the assertion. */
export function actorOf(event: Pick<AnyRequestEvent, 'locals'>): Actor {
	const actor = event.locals.actor;
	if (!actor) throw new ForbiddenError('authentication required');
	return actor;
}

/**
 * The actor, or the Guest principal for an anonymous request. ONLY for the
 * endpoints on the hooks anonymous allowlist — everything else keeps actorOf,
 * so a gate mistake fails closed (403) instead of running as Guest. Guest is
 * a real principals row: attribution columns stay NOT NULL, and access flows
 * through visibility modes alone (its household is empty).
 */
export function actorOrGuest(event: Pick<AnyRequestEvent, 'locals'>): Actor {
	return event.locals.actor ?? getPrincipal(db, GUEST_PRINCIPAL_ID);
}

/** Parse and validate a JSON body; malformed JSON or shape mismatch → 400. */
export async function readBody<T>(event: AnyRequestEvent, schema: ZodType<T>): Promise<T> {
	let data: unknown;
	try {
		data = await event.request.json();
	} catch {
		throw new ValidationError('request body must be valid JSON');
	}
	const parsed = schema.safeParse(data);
	if (!parsed.success) {
		const details = parsed.error.issues
			.map((i) => (i.path.length ? `${i.path.join('.')}: ${i.message}` : i.message))
			.join('; ');
		throw new ValidationError(details);
	}
	return parsed.data;
}

/**
 * Anonymous uploads, per IP. Signed-in accounts are not limited here — they
 * are attributable and removable, and their household owns the subject anyway.
 * A leaked `link-write` URL is the case this exists for: the per-file ceiling
 * in `uploads.ts` bounds one request, and this bounds how many of them arrive.
 */
const guestUploads = new RateLimiter(20, 60 * 60 * 1000);

/**
 * Read an upload: the raw request body, named by a `filename` query parameter.
 *
 * RAW BYTES RATHER THAN `multipart/form-data`, and that is a correctness
 * requirement rather than a preference. SvelteKit refuses cross-site form
 * submissions before `handle` ever runs, and its definition of a form is the
 * content type — `multipart/form-data`, `application/x-www-form-urlencoded` and
 * `text/plain`. A `curl -F` upload sends no Origin header, so it came back 403
 * with no route of ours involved, and the check is skipped in dev
 * (`__SVELTEKIT_DEV__`), so it only appeared against the production build.
 *
 * A binary content type is not on that list, and it does not need to be: it is
 * not a "simple" request for CORS either, so a cross-origin attempt is stopped
 * by the preflight. Same protection, minus the 403 for every non-browser
 * client. Callers must therefore send a NON-FORM content type — the shared
 * client sends `application/octet-stream` explicitly for exactly this reason.
 *
 * Separate from `readBody` because zod validates parsed JSON and this is a
 * stream of bytes. The per-actor SIZE ceiling is deliberately enforced in the
 * service, not here, so the MCP surface (which never touches this function)
 * cannot bypass it.
 */
export async function readUpload(
	event: AnyRequestEvent,
	actor: Actor
): Promise<{ filename: string; bytes: Uint8Array }> {
	if (actor.id === GUEST_PRINCIPAL_ID) {
		let ip = 'unknown';
		try {
			ip = event.getClientAddress();
		} catch {
			// No socket address in this environment; the shared bucket still limits.
		}
		if (!guestUploads.consume(ip)) {
			throw new RateLimitError('too many uploads from this address; try again later');
		}
	}

	const filename = event.url.searchParams.get('filename')?.trim();
	// Required rather than defaulted: the extension is what decides the stored
	// content type, so an unnamed upload would silently become an opaque
	// download. Better to say so than to guess.
	if (!filename) {
		throw new ValidationError('a ?filename= query parameter is required');
	}
	const bytes = new Uint8Array(await event.request.arrayBuffer());
	if (bytes.byteLength === 0) throw new ValidationError('the request body is empty');
	return { filename, bytes };
}

/** Parse an optional ISO date string (already shape-checked by zod). */
export function parseDate(value: string | null | undefined): Date | null | undefined {
	if (value === undefined) return undefined;
	if (value === null) return null;
	const date = new Date(value);
	if (Number.isNaN(date.getTime())) throw new ValidationError(`invalid date: ${value}`);
	return date;
}
