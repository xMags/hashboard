import { json } from '@sveltejs/kit';
import type { Db } from '../db/client';
import type { Actor } from '../services/access';
import { listCardAttachments, listDocAttachments } from '../services/attachments';
import { getBoard } from '../services/boards';
import { getCardWithDoc, listAssignees, listCardLabels, listBoardCards } from '../services/cards';
import { listColumns } from '../services/columns';
import { listCardComments } from '../services/comments';
import { getDoc } from '../services/docs';
import { listLabels } from '../services/labels';
import { listCardDocs, listDocCards } from '../services/links';
import { getPrincipal, listPrincipals } from '../services/principals';
import { renderBoardMarkdown, renderCardMarkdown, renderDocMarkdown } from './markdown';

export type RenditionKind = 'markdown' | 'json';
export type Resource = { type: 'board' | 'card' | 'doc'; id: string };

/**
 * What rendition does this request ask for? A `.md` suffix wins over any
 * Accept header (browsers always prefer html; copy-URL-append-.md must still
 * work); otherwise an explicit Accept for markdown or JSON selects those.
 * kind null = fall through to normal (HTML) routing.
 */
export function wantedRendition(
	pathname: string,
	accept: string | null
): { target: string; kind: RenditionKind | null; forced: boolean } {
	if (pathname.endsWith('.md')) {
		return { target: pathname.slice(0, -'.md'.length), kind: 'markdown', forced: true };
	}
	const header = accept ?? '';
	if (header.includes('text/markdown'))
		return { target: pathname, kind: 'markdown', forced: false };
	if (header.includes('application/json') && !header.includes('text/html')) {
		return { target: pathname, kind: 'json', forced: false };
	}
	return { target: pathname, kind: null, forced: false };
}

const RESOURCE_PATTERN = /^\/(boards|cards|docs)\/([^/]+)$/;

export function matchResource(pathname: string): Resource | null {
	const match = RESOURCE_PATTERN.exec(pathname);
	if (!match) return null;
	const type = match[1] === 'boards' ? 'board' : match[1] === 'cards' ? 'card' : 'doc';
	return { type, id: match[2] };
}

/**
 * Does the response to this request depend on its `Accept` header?
 *
 * True for a GET on a resource's canonical URL, whichever rendition it ends up
 * serving (the HTML page included): the same URL answers with HTML, markdown
 * or JSON. Without `Vary: Accept` on every one of those answers, a cache keyed
 * by URL alone (the browser's own, on Back) hands one rendition to a request
 * for another, a JSON body where a page should be. A `.md` URL is a separate
 * URL that always serves markdown, so it does not vary.
 */
export function variesByAccept(method: string, pathname: string): boolean {
	return method === 'GET' && !pathname.endsWith('.md') && matchResource(pathname) !== null;
}

function markdownResponse(body: string): Response {
	return new Response(body, {
		headers: { 'content-type': 'text/markdown; charset=utf-8' }
	});
}

/** Render the requested rendition; throws NotFoundError like any service read. */
export function renderRendition(
	db: Db,
	actor: Actor,
	resource: Resource,
	kind: RenditionKind
): Response {
	if (resource.type === 'doc') {
		const doc = getDoc(db, actor, resource.id);
		// The JSON rendition stays the plain doc, identical to GET /api/v1/docs/:id;
		// backlinks have their own endpoint there, so only markdown carries them.
		if (kind === 'json') return json(doc);
		const linkedCards = doc.kind === 'standalone' ? listDocCards(db, actor, doc.id) : [];
		// A card doc's files belong to its card, so this is empty for that kind:
		// the card's own rendition is where they appear.
		const files = listDocAttachments(db, actor, doc.id);
		return markdownResponse(renderDocMarkdown(doc, linkedCards, files));
	}
	if (resource.type === 'card') {
		const { card, doc } = getCardWithDoc(db, actor, resource.id);
		const labelIds = listCardLabels(db, actor, card.id);
		const assigneeIds = listAssignees(db, actor, card.id);
		const linkedDocs = listCardDocs(db, actor, card.id);
		const attachments = listCardAttachments(db, actor, card.id);
		if (kind === 'json') {
			// Must stay identical to the GET /api/v1/cards/:id composite.
			return json({ card, doc, assignees: assigneeIds, labelIds, linkedDocs, attachments });
		}
		const labels = listLabels(db).filter((l) => labelIds.includes(l.id));
		const assignees = assigneeIds.map((id) => getPrincipal(db, id));
		const principals = listPrincipals(db);
		const comments = listCardComments(db, actor, card.id).map((comment) => ({
			comment,
			author: principals.find((p) => p.id === comment.authorId)
		}));
		return markdownResponse(
			renderCardMarkdown({ card, doc, labels, assignees, linkedDocs, attachments, comments })
		);
	}
	const board = getBoard(db, actor, resource.id);
	const columns = listColumns(db, actor, board.id);
	const cards = listBoardCards(db, actor, board.id);
	if (kind === 'json') return json({ board, columns, cards });
	return markdownResponse(renderBoardMarkdown({ board, columns, cards }));
}
