import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { listPrincipals } from '$lib/server/services/principals';
import { principalView } from '$lib/server/views';

// actorOf is explicit here (not just the hooks gate): this route sits next to
// the anonymous allowlist and must fail closed if that list is ever widened.
// Rows go through principalView — the raw principal carries email/oidcSubject,
// which is admin-endpoint material, not directory material.
export const GET = api((event) => {
	actorOf(event);
	return listPrincipals(db).map(principalView);
});
