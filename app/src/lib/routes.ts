import { resolve } from '$app/paths';
import type { ResolvedPathname } from '$app/types';

/**
 * Every internal link in the app, in one place.
 *
 * Built on SvelteKit's `resolve()`, which maps a ROUTE ID to a URL. Two things
 * follow, and both are worth the indirection:
 *
 *   1. A link to a route that does not exist is a type error, not a 404 that
 *      someone finds later. This is not hypothetical: building these screens
 *      produced two dead links (a `/revisions` page that was never written and
 *      a `/search` page that did not exist yet) and this is what caught them.
 *   2. If the app is ever mounted under a base path, every link follows,
 *      because none of them is a hand-written string.
 *
 * Route IDs include the `(app)` group, which is why they do not look like the
 * URLs they produce: `/(app)/boards/[id]` resolves to `/boards/<id>`.
 *
 * NOT here: `/api/*`, `/llms.txt`, `/mcp` and the `.md` renditions. Those are
 * endpoints rather than pages; the client router cannot navigate to them, so
 * they are written as plain hrefs with `rel="external"` to force a real
 * navigation. That is a correctness point, not a lint workaround.
 */
export const routes = {
	landing: (): ResolvedPathname => resolve('/'),

	overview: (): ResolvedPathname => resolve('/(app)/overview'),
	search: (): ResolvedPathname => resolve('/(app)/search'),
	agents: (): ResolvedPathname => resolve('/(app)/agents'),
	tokens: (): ResolvedPathname => resolve('/(app)/tokens'),
	labels: (): ResolvedPathname => resolve('/(app)/labels'),
	admin: (): ResolvedPathname => resolve('/(app)/admin'),
	account: (): ResolvedPathname => resolve('/(app)/account'),

	docs: (): ResolvedPathname => resolve('/(app)/docs'),
	doc: (id: string): ResolvedPathname => resolve('/(app)/docs/[id]', { id }),
	boards: (): ResolvedPathname => resolve('/(app)/boards'),
	board: (id: string): ResolvedPathname => resolve('/(app)/boards/[id]', { id }),
	boardActivity: (id: string): ResolvedPathname => resolve('/(app)/boards/[id]/activity', { id }),
	card: (id: string): ResolvedPathname => resolve('/(app)/cards/[id]', { id }),

	login: (): ResolvedPathname => resolve('/auth/login')
} as const;

/** A breadcrumb, resolved where it is created rather than in the topbar. */
export type Crumb = { label: string; href?: ResolvedPathname };
