import { invalidateAll } from '$app/navigation';
import { attempt } from '$lib/api';

/** Run a mutation, then show the page as the server now has it. */
export async function change(
	action: () => Promise<unknown>,
	whenItFails: string
): Promise<boolean> {
	const ok = await attempt(action, whenItFails);
	if (ok) await invalidateAll();
	return ok;
}
