import { toasts } from '$lib/toast.svelte';

/**
 * The browser's client for `/api/v1`.
 *
 * The UI talks to the same REST API agents do, rather than to a set of
 * page-private form actions. That is not purity; it is the cheapest way to
 * keep the promise that a capability cannot exist on one surface and be
 * missing from another. If the board can move a card, `POST /cards/:id/move`
 * moved it, and an agent can do exactly the same thing.
 */

export class ApiError extends Error {
	constructor(
		readonly status: number,
		message: string,
		/** Present on a 409 from a doc save: the version someone else wrote. */
		readonly currentVersion?: number
	) {
		super(message);
		this.name = 'ApiError';
	}
}

type Body = Record<string, unknown> | undefined;

async function request<T>(method: string, path: string, body?: Body): Promise<T> {
	const response = await fetch(`/api/v1${path}`, {
		method,
		headers: body ? { 'content-type': 'application/json' } : undefined,
		body: body ? JSON.stringify(body) : undefined
	});

	if (response.status === 204) return undefined as T;

	const payload = await response.json().catch(() => null);
	if (!response.ok) {
		const message =
			(payload as { error?: string } | null)?.error ?? `request failed (${response.status})`;
		throw new ApiError(
			response.status,
			message,
			(payload as { currentVersion?: number } | null)?.currentVersion
		);
	}
	return payload as T;
}

/**
 * Upload a file as a raw body, named by a query parameter.
 *
 * `application/octet-stream` IS LOAD-BEARING and must not be removed as
 * redundant. SvelteKit rejects cross-site form submissions before any hook
 * runs, and it decides what a form is from the content type, which includes
 * `text/plain`. Left to itself, fetch would label a dropped `.txt` file
 * `text/plain` and the upload would come back 403 in production while a `.png`
 * went through, since the check is disabled in dev. Overriding the header makes
 * every file take the same path.
 */
async function upload<T>(path: string, file: File, method: 'POST' | 'PUT' = 'POST'): Promise<T> {
	const response = await fetch(
		`/api/v1${path}?filename=${encodeURIComponent(file.name || 'file')}`,
		{ method, body: file, headers: { 'content-type': 'application/octet-stream' } }
	);
	const payload = await response.json().catch(() => null);
	if (!response.ok) {
		throw new ApiError(
			response.status,
			(payload as { error?: string } | null)?.error ?? `upload failed (${response.status})`
		);
	}
	return payload as T;
}

export const api = {
	get: <T>(path: string) => request<T>('GET', path),
	upload,
	post: <T>(path: string, body?: Body) => request<T>('POST', path, body),
	patch: <T>(path: string, body?: Body) => request<T>('PATCH', path, body),
	put: <T>(path: string, body?: Body) => request<T>('PUT', path, body),
	delete: <T>(path: string) => request<T>('DELETE', path)
};

/**
 * Run a mutation, surfacing any failure as a toast and reporting whether it
 * succeeded, so callers can roll an optimistic update back.
 *
 * Swallowing the error would leave the UI showing a state the server rejected,
 * which on a board means a card that looks moved and is not.
 */
export async function attempt(
	action: () => Promise<unknown>,
	whenItFails: string
): Promise<boolean> {
	try {
		await action();
		return true;
	} catch (error) {
		const detail = error instanceof ApiError ? error.message : 'the server did not respond';
		toasts.push(`${whenItFails}: ${detail}`);
		return false;
	}
}
