import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { RequestHandler } from './$types';

/** Where each old settings page is now, as a section of the one page. */
const SECTIONS: Record<string, string> = {
	account: 'account',
	labels: 'labels',
	tokens: 'tokens',
	admin: 'people'
};

export const GET: RequestHandler = ({ params }) => {
	redirect(308, `${resolve('/(app)/settings')}#${SECTIONS[params.page]}`);
};
