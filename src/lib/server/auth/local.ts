import { env } from '$env/dynamic/private';
import { ForbiddenError } from '../errors';

/**
 * Whether local username/password sign-in exists on this instance.
 *
 * On by default. `LOCAL_AUTH_ENABLED=false` turns it off everywhere at once:
 * the sign-in page stops offering it, and the JSON login, registration and
 * add-a-password endpoints refuse, so an instance that delegates sign-in
 * entirely (to OIDC or a sign-in add-on) has no password door left open behind the UI.
 */
export function localAuthEnabled(): boolean {
	return (env.LOCAL_AUTH_ENABLED ?? '').trim().toLowerCase() !== 'false';
}

export function assertLocalAuthEnabled(): void {
	if (!localAuthEnabled()) {
		throw new ForbiddenError('password sign-in is disabled on this instance');
	}
}
