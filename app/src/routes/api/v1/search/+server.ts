import { actorOf, api } from '$lib/server/api';
import { db } from '$lib/server/db';
import { search } from '$lib/server/services/search';

export const GET = api((event) =>
	search(db, actorOf(event), event.url.searchParams.get('q') ?? '')
);
