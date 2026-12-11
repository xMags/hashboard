import { describe, expect, it } from 'vitest';
import { anonymousAllowed } from './anonymous';

const id = 'f4b8a54e-8c1d-4a08-a0a5-3f5a5a2b6c7d';

describe('anonymousAllowed', () => {
	it('admits the three shareable pages, including their data requests', () => {
		expect(anonymousAllowed('GET', `/boards/${id}`)).toBe(true);
		expect(anonymousAllowed('GET', `/cards/${id}`)).toBe(true);
		expect(anonymousAllowed('GET', `/docs/${id}`)).toBe(true);
		// SvelteKit client-side navigation / preloadData / invalidateAll
		expect(anonymousAllowed('GET', `/cards/${id}/__data.json`)).toBe(true);
	});

	it('admits exactly the sharing API surface', () => {
		expect(anonymousAllowed('GET', `/api/v1/cards/${id}`)).toBe(true);
		expect(anonymousAllowed('PUT', `/api/v1/docs/${id}`)).toBe(true);
		expect(anonymousAllowed('PATCH', `/api/v1/cards/${id}`)).toBe(true);
		expect(anonymousAllowed('POST', '/api/v1/cards')).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/cards/${id}/move`)).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/boards/${id}/columns`)).toBe(true);
		expect(anonymousAllowed('PATCH', `/api/v1/columns/${id}`)).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/columns/${id}/move`)).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/docs/${id}/comments`)).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/cards/${id}/attachments`)).toBe(true);
		expect(anonymousAllowed('POST', `/api/v1/docs/${id}/attachments`)).toBe(true);
	});

	it('serves attachment bytes, which a shared page embeds without credentials', () => {
		expect(anonymousAllowed('GET', `/attachments/${id}`)).toBe(true);
		// The handler asserts the subject's read; this only widens reachability.
		// A filename is never part of the path: hooks.server.ts would treat a
		// trailing `.md` as a forced rendition and never reach the handler.
		expect(anonymousAllowed('GET', `/attachments/${id}/report.md`)).toBe(false);
	});

	it('serves agent pictures, which shared pages draw beside names, and nothing else', () => {
		expect(anonymousAllowed('GET', `/avatars/${id}`)).toBe(true);
		// Changing one stays authenticated.
		expect(anonymousAllowed('PUT', `/api/v1/agents/${id}/avatar`)).toBe(false);
		expect(anonymousAllowed('DELETE', `/api/v1/agents/${id}/avatar`)).toBe(false);
	});

	it('refuses everything deliberately left out', () => {
		// subpaths of the pages (activity stays authenticated)
		expect(anonymousAllowed('GET', `/boards/${id}/activity`)).toBe(false);
		// raw feed/revision endpoints bypass the visibility re-checks
		expect(anonymousAllowed('GET', `/api/v1/boards/${id}/activity`)).toBe(false);
		expect(anonymousAllowed('GET', `/api/v1/docs/${id}/revisions`)).toBe(false);
		// grant-minting and administer verbs
		expect(anonymousAllowed('PUT', `/api/v1/cards/${id}/assignees/${id}`)).toBe(false);
		expect(anonymousAllowed('PUT', `/api/v1/cards/${id}/links/${id}`)).toBe(false);
		expect(anonymousAllowed('POST', `/api/v1/cards/${id}/detach`)).toBe(false);
		expect(anonymousAllowed('POST', `/api/v1/cards/${id}/archive`)).toBe(false);
		expect(anonymousAllowed('PATCH', `/api/v1/docs/${id}`)).toBe(false); // visibility flip
		expect(anonymousAllowed('DELETE', `/api/v1/docs/${id}`)).toBe(false);
		expect(anonymousAllowed('DELETE', `/api/v1/comments/${id}`)).toBe(false);
		// listing is discovery and deleting is administration; only upload opens
		expect(anonymousAllowed('GET', `/api/v1/cards/${id}/attachments`)).toBe(false);
		expect(anonymousAllowed('DELETE', `/api/v1/attachments/${id}`)).toBe(false);
		// directories and discovery
		expect(anonymousAllowed('GET', '/api/v1/principals')).toBe(false);
		expect(anonymousAllowed('GET', '/api/v1/search?q=x')).toBe(false);
		expect(anonymousAllowed('GET', '/api/v1/boards')).toBe(false);
		expect(anonymousAllowed('GET', '/overview')).toBe(false);
	});
});
