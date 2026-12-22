import type { ParamMatcher } from '@sveltejs/kit';

/** The addresses the settings had while each was a page of its own. */
const OLD_PAGES = ['account', 'labels', 'tokens', 'admin'];

export const match: ParamMatcher = (param) => OLD_PAGES.includes(param);
