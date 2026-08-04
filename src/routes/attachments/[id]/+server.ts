import { actorOrGuest } from '$lib/server/api';
import { db } from '$lib/server/db';
import { NotFoundError } from '$lib/server/errors';
import { readBlob } from '$lib/server/storage';
import { contentDisposition, isInlineType } from '$lib/server/uploads';
import { getAttachment } from '$lib/server/services/attachments';
import type { RequestHandler } from './$types';

/**
 * The bytes of an attachment.
 *
 * TOP-LEVEL, and the filename is NOT in the path — that is a hard constraint,
 * not a style choice. `hooks.server.ts` treats any pathname ending in `.md` as
 * a forced markdown rendition before routing happens, so `/attachments/<id>/
 * notes.md` would be swallowed by the negotiator and answered 404 without this
 * handler ever running. The name rides in Content-Disposition instead.
 *
 * Not wrapped in `api()`: this returns bytes rather than JSON, and it owes an
 * anonymous caller the same answer the rendition layer gives — 401, never 404,
 * so a probe cannot distinguish "missing" from "not shared with you".
 */
export const GET: RequestHandler = (event) => {
	const actor = actorOrGuest(event);
	let attachment;
	try {
		attachment = getAttachment(db, actor, event.params.id);
	} catch (e) {
		if (e instanceof NotFoundError) {
			if (!event.locals.actor) return new Response('unauthorized', { status: 401 });
			return new Response('not found', { status: 404 });
		}
		throw e;
	}

	// Content is immutable for a given id, so the digest is a free strong ETag —
	// and answering the revalidation before touching the disk is the point.
	const etag = `"${attachment.sha256}"`;
	if (event.request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers: { etag } });
	}

	let bytes;
	try {
		bytes = readBlob(attachment.id);
	} catch (e) {
		// A row whose file is gone is real data loss, not a routing miss. Loud in
		// the log, ordinary 404 on the wire — the visitor can do nothing with a
		// stack trace, and the operator needs to see this.
		console.error(`attachment ${attachment.id} has no file on disk`, e);
		return new Response('not found', { status: 404 });
	}

	return new Response(bytes, {
		headers: {
			// The stored type, chosen server-side from the extension — the
			// uploader's declared Content-Type is never echoed back.
			'content-type': attachment.contentType,
			'content-disposition': contentDisposition(
				attachment.filename,
				isInlineType(attachment.contentType)
			),
			// Everything not on the inline allowlist downloads rather than renders.
			// These two are the backstop for that decision: `nosniff` stops a
			// browser second-guessing the type, and the sandbox CSP neuters any
			// document that does end up rendered — this is the app's own origin,
			// where a stored script would sit inside the session cookie's reach.
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
			// Private: shared caches must not hold bytes whose access check ran
			// against one particular viewer.
			'cache-control': 'private, max-age=31536000, immutable',
			etag
		}
	});
};
