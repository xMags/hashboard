import { openApiSpec } from '$lib/server/openapi/spec';
import { json } from '@sveltejs/kit';

export const GET = () => json(openApiSpec);
