import { actorOf } from '$lib/server/api';
import { db } from '$lib/server/db';
import { buildMcpServer } from '$lib/server/mcp/server';
import { WebStandardStreamableHTTPServerTransport } from '@modelcontextprotocol/sdk/server/webStandardStreamableHttp.js';
import { json } from '@sveltejs/kit';
import type { RequestHandler } from './$types';

// Stateless streamable HTTP: every POST is an independent JSON-RPC exchange
// authenticated by the bearer token (the hooks gate guarantees an actor).
// A fresh server+transport pair per request keeps requests isolated and fits
// the sync service layer, with no session state to manage.
export const POST: RequestHandler = async (event) => {
	const actor = actorOf(event);
	const server = buildMcpServer(db, actor);
	const transport = new WebStandardStreamableHTTPServerTransport({
		sessionIdGenerator: undefined, // stateless mode
		enableJsonResponse: true
	});
	await server.connect(transport);
	return transport.handleRequest(event.request);
};

// Stateless servers have no SSE stream to resume and no session to delete.
export const GET: RequestHandler = () =>
	json({ error: 'stateless server: POST JSON-RPC messages to this endpoint' }, { status: 405 });

export const DELETE: RequestHandler = () =>
	json({ error: 'stateless server: no session to delete' }, { status: 405 });
