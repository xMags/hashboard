/**
 * THE anonymous surface: the complete list of requests allowed past the
 * hooks gate without an actor, added for link-based sharing (visibility
 * `link-read` / `link-write` / `public`). Everything else stays behind auth
 * exactly as before.
 *
 * Two layers of defense: this gate bounds which handlers are reachable at
 * all, and every service called by an allowlisted handler enforces the
 * visibility predicates itself (an anonymous request runs as the Guest
 * principal, whose household is empty). Widen this list only together with a
 * review of the handler's whole service chain.
 *
 * Deliberately absent: principals, search, labels, assignees, links,
 * archive/unarchive, detach, deletes, revisions, raw activity feeds (they
 * return rows that bypass the feed's visibility re-checks), agents, tokens,
 * admin, MCP, and attachment LISTING (the resource pages already ship the list
 * a visitor is allowed to see).
 */

/**
 * The three shareable resource pages (the canonical URLs that ARE the share
 * links), plus their `__data.json` forms: SvelteKit fetches those for
 * client-side navigation, `invalidateAll`, the board page's card overlay
 * (`preloadData`), and `?feed=` paging, so blocking them would break the
 * anonymous UI while the page itself renders fine.
 */
const PAGE = /^\/(boards|cards|docs)\/[^/]+(\/__data\.json)?$/;

/**
 * Attachment bytes. Not a page and not under /api/v1, but the same kind of
 * grant: a file on a link-shared card is part of what the link shares, and an
 * `<img>` on an anonymously-rendered page fetches without credentials. The
 * handler asserts the SUBJECT's read for every request, so this widens
 * reachability only; an attachment on a private card still answers 401.
 */
const ATTACHMENT = /^\/attachments\/[^/]+$/;

/**
 * Principal pictures. Shared pages draw their agents with them, and the
 * picture says no more than the name beside it, which those pages already
 * show; the route has no per-viewer check to make (routes/avatars).
 */
const AVATAR = /^\/avatars\/[^/]+$/;

const API: Array<{ method: string; pattern: RegExp }> = [
	// composite reads (the JSON renditions of the three resources)
	{ method: 'GET', pattern: /^\/api\/v1\/(boards|cards|docs)\/[^/]+$/ },
	// doc autosave (service: canWriteDoc; stale baseVersion → 409)
	{ method: 'PUT', pattern: /^\/api\/v1\/docs\/[^/]+$/ },
	// board/card field updates (visibility inside a PATCH stays administer-gated)
	{ method: 'PATCH', pattern: /^\/api\/v1\/(boards|cards)\/[^/]+$/ },
	// card create (service: Guest needs a writable column, forced private)
	{ method: 'POST', pattern: /^\/api\/v1\/cards$/ },
	{ method: 'POST', pattern: /^\/api\/v1\/cards\/[^/]+\/move$/ },
	// board structure edits for link-write boards
	{ method: 'POST', pattern: /^\/api\/v1\/boards\/[^/]+\/columns$/ },
	{ method: 'PATCH', pattern: /^\/api\/v1\/columns\/[^/]+$/ },
	{ method: 'POST', pattern: /^\/api\/v1\/columns\/[^/]+\/move$/ },
	// commenting requires write on the subject
	{ method: 'POST', pattern: /^\/api\/v1\/(cards|docs)\/[^/]+\/comments$/ },
	// uploading requires write on the subject, and is additionally held down by
	// a smaller per-file ceiling for Guest plus a per-IP limiter (see api.ts):
	// a leaked link-write URL costs bytes on someone's disk, not just rows.
	// Listing and deleting attachments stay authenticated.
	// (the ?filename= query is not part of the pathname this matches)
	{ method: 'POST', pattern: /^\/api\/v1\/(cards|docs)\/[^/]+\/attachments$/ }
];

export function anonymousAllowed(method: string, pathname: string): boolean {
	if (
		method === 'GET' &&
		(PAGE.test(pathname) || ATTACHMENT.test(pathname) || AVATAR.test(pathname))
	)
		return true;
	return API.some((rule) => rule.method === method && rule.pattern.test(pathname));
}
