import { renderLlmsTxt } from '$lib/server/openapi/spec';

export const GET = () =>
	new Response(renderLlmsTxt(), {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
