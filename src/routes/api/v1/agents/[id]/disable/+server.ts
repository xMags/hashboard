import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { disableAgent } from '$lib/server/services/principals';

// An action endpoint, not a PATCH: deactivating is not a field update — it
// revokes the agent's ability to authenticate and takes it off every card it
// held. Mirrors the card archive/unarchive pair.
export const POST = api((event) => disableAgent(db, actorOf(event), event.params.id!));
