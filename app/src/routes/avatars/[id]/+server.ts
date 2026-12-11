import { db } from '$lib/server/db';
import { getAvatar } from '$lib/server/services/principals';
import { readAvatar } from '$lib/server/storage';
import type { RequestHandler } from './$types';

/**
 * A principal's picture.
 *
 * Open to anonymous visitors (lib/server/anonymous.ts): a shared board shows
 * its agents' names to them, and the picture says no more than the name.
 * Unlike attachment bytes there is no per-viewer check, so shared caches may
 * hold it, and the URL carries the digest (constants.ts#avatarUrl), so the
 * bytes behind it never change.
 *
 * Hardened like attachments even though only sniffed PNG, JPEG and WebP are
 * ever stored: the type served is the one the server sniffed, and `nosniff`
 * plus the sandbox CSP stay as the backstop on this origin.
 */
export const GET: RequestHandler = ({ params, request }) => {
	const avatar = getAvatar(db, params.id);
	if (!avatar) return new Response('not found', { status: 404 });

	const etag = `"${avatar.sha256}"`;
	if (request.headers.get('if-none-match') === etag) {
		return new Response(null, { status: 304, headers: { etag } });
	}

	let bytes;
	try {
		bytes = readAvatar(params.id, avatar.sha256);
	} catch (e) {
		// A row naming a picture whose file is gone; loud in the log, initials
		// would be the honest fallback but the client cannot tell, so 404.
		console.error(`avatar for ${params.id} has no file on disk`, e);
		return new Response('not found', { status: 404 });
	}

	return new Response(bytes, {
		headers: {
			'content-type': avatar.type,
			'x-content-type-options': 'nosniff',
			'content-security-policy': "default-src 'none'; sandbox",
			'cache-control': 'public, max-age=31536000, immutable',
			etag
		}
	});
};
