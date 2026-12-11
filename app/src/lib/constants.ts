/**
 * The one synthetic principal that stands in for every unauthenticated visitor
 * acting through a share link (visibility `link-write`). It exists so that
 * anonymous edits satisfy the NOT NULL attribution columns (doc_revisions,
 * activity, comments) without rebuilding any table: it is a real principals
 * row, seeded by migration 0005 with this exact id.
 *
 * Guest owns nothing: `household()` returns [] for it, so creator/household
 * grants (including canAdminister) never apply. It can never authenticate:
 * no OIDC subject, no local credentials, and token issuance is
 * household-gated. Shared client/server so pickers can exclude it by id.
 */
export const GUEST_PRINCIPAL_ID = '00000000-0000-4000-8000-000000000001';

/**
 * The content types an attachment may be served with `Content-Disposition:
 * inline`, and therefore the only ones a browser will render in place.
 *
 * Shared client/server deliberately: the serving route decides disposition from
 * this set, the attachment list decides whether to draw a thumbnail, and the
 * editor decides whether a dropped file becomes an `![](…)` embed or a link. If
 * any of those re-derived it from a file extension they would drift, and the
 * visible symptom would be an image that renders as a download or, worse, a
 * file the UI treats as an image while the server refuses to display it.
 *
 * SVG IS DELIBERATELY ABSENT despite being an image: it is a document format
 * that can carry `<script>`, and attachments are served from the app's own
 * origin, where that script would sit within reach of the session cookie. PDF
 * is absent for the weaker form of the same reason: its viewer runs
 * JavaScript. Both still upload and download normally.
 */
export const INLINE_IMAGE_TYPES: readonly string[] = [
	'image/png',
	'image/jpeg',
	'image/gif',
	'image/webp',
	'image/avif'
];

export function isImageContentType(contentType: string): boolean {
	return INLINE_IMAGE_TYPES.includes(contentType);
}

/**
 * Where a principal's picture lives. The digest rides in the query so a new
 * picture is a new URL: the bytes behind one URL never change, which is what
 * lets the route mark them immutable.
 */
export function avatarUrl(principalId: string, sha256: string): string {
	return `/avatars/${principalId}?v=${sha256.slice(0, 16)}`;
}

/** Where an attachment's bytes live. The one place this path is spelled out. */
export function attachmentUrl(id: string): string {
	return `/attachments/${id}`;
}
