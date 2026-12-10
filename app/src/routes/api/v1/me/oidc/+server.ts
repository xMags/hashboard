import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { unlinkOidcSubject } from '$lib/server/services/principals';

/** Unlink the OIDC identity; refused unless local credentials remain. */
export const DELETE = api((event) => unlinkOidcSubject(db, actorOf(event)));
