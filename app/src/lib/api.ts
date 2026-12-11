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
 * Server messages that describe what the person typed, rewritten as sentences.
 *
 * The API's own error strings are a contract with agents and scripts: terse,
 * lowercase, and free to name internals (`neighbor card is not in the target
 * column`). They are never shown as they are. Only the ones about the
 * person's own input are worth repeating, and only in these words; a message
 * missing from this list (a reworded one included) falls back to the plain
 * sentence for its status, so the failure mode is a vaguer message, never a
 * raw one.
 */
const INPUT_MESSAGES: Array<[RegExp, string]> = [
	[/^invalid username or password$/, "That username and password don't match."],
	[/^username is already taken$/, 'That username is taken. Try another.'],
	[/^password must be at least (\d+) characters$/, 'Use a password of at least $1 characters.'],
	[/^password must be at most (\d+) characters$/, 'Use a password of $1 characters or fewer.'],
	[
		/^invalid, expired, or already-used invite code$/,
		"That invite code doesn't work. It may have expired or been used."
	],
	[/^registration is invite-only/, 'You need an invite code to create an account.'],
	[/^registration is disabled$/, 'New accounts are turned off here.'],
	[/^password sign-in is disabled/, 'Password sign-in is turned off here.'],
	[/^card title must not be empty$/, 'A card needs a title.'],
	[/^board name must not be empty$/, 'A board needs a name.'],
	[/^column name must not be empty$/, 'A column needs a name.'],
	[/^doc title must not be empty$/, 'A document needs a title.'],
	[/^label name must not be empty$/, 'A label needs a name.'],
	[/^label '.*' already exists$/, 'A label with that name already exists.'],
	[/^the file is empty$/, 'That file is empty.'],
	[/^invite already used/, 'That invite has already been used.'],
	[/^the superadmin cannot be modified$/, "The owner's account can't be changed."],
	[/^that agent is deactivated$/, 'That agent is turned off.']
];

/** What a failure means to the person, by kind, when no better words exist. */
function byStatus(status: number): string {
	if (status === 401) return "You've been signed out. Sign in and try again.";
	if (status === 403) return "You don't have permission to do that.";
	if (status === 404) return "It may have been deleted, or it isn't shared with you.";
	if (status === 409) return 'Someone else changed it first. Reload and try again.';
	if (status === 413) return 'That file is too large.';
	if (status === 429) return 'Too many tries. Wait a minute and try again.';
	if (status >= 500) return 'Something went wrong on our side. Try again.';
	return "That didn't work. Check what you entered and try again.";
}

/**
 * The one way the UI turns a failure into words. Never returns a raw server
 * message, a status code or an exception's text.
 */
export function describeError(error: unknown): string {
	if (!(error instanceof ApiError)) {
		// fetch rejects only when no response arrived at all.
		return typeof navigator !== 'undefined' && navigator.onLine === false
			? "You're offline. Check your connection and try again."
			: "Can't reach the server. Try again in a moment.";
	}
	for (const [pattern, text] of INPUT_MESSAGES) {
		const match = error.message.match(pattern);
		// Only the captured groups carry over (a number, say), never the rest
		// of the server's sentence.
		if (match) return text.replace(/\$(\d)/g, (_, group: string) => match[Number(group)] ?? '');
	}
	return byStatus(error.status);
}

/**
 * Report a failed action: what didn't happen, then why, in plain words.
 * `whenItFails` names the action ("Could not move the card").
 */
export function reportFailure(whenItFails: string, error: unknown): void {
	toasts.push(`${whenItFails}. ${describeError(error)}`);
}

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
		reportFailure(whenItFails, error);
		return false;
	}
}
