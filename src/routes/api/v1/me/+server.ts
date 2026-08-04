import { actorOf, api } from '$lib/server/api';

export const GET = api((event) => actorOf(event));
