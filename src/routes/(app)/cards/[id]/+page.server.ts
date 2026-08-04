import { singleCardView } from '$lib/server/card-summary';
import { routes, type Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { viewerOrGuest } from '$lib/server/guard';
import { cardFeed } from '$lib/server/services/activity';
import { canAdministerCard, canWriteCard, household } from '$lib/server/services/access';
import { getBoard } from '$lib/server/services/boards';
import { getCardWithDoc } from '$lib/server/services/cards';
import { getColumn } from '$lib/server/services/columns';
import { listCardComments } from '$lib/server/services/comments';
import { listDocs } from '$lib/server/services/docs';
import { enrichFeed } from '$lib/server/services/feed';
import { listLabels } from '$lib/server/services/labels';
import { listCardDocs } from '$lib/server/services/links';
import { listPrincipals, listPrincipalsById } from '$lib/server/services/principals';
import { listCardAttachments } from '$lib/server/services/attachments';
import {
	attachmentView,
	commentView,
	docView,
	feedItemView,
	labelView,
	linkedDocView,
	principalDirectory
} from '$lib/server/views';
import { NotFoundError } from '$lib/server/errors';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

const FEED_LIMIT = 30;
const FEED_MAX = 500;

export const load: PageServerLoad = ({ locals, params, url }) => {
	// Link-shareable page: anonymous visitors run as Guest, and the access
	// checks below answer per visibility mode. `viewer` stays the signed-in
	// principal or null — the payload is trimmed for the anonymous case.
	const viewer = locals.actor;
	const actor = viewerOrGuest(locals);

	let card, doc;
	try {
		({ card, doc } = getCardWithDoc(db, actor, params.id));
	} catch (e) {
		// NotFound is deliberately also what an invisible card throws, so this
		// answer is identical whether the card is missing or merely not yours.
		// An anonymous browser gets the sign-in door instead of a dead end.
		if (e instanceof NotFoundError) {
			if (!viewer) redirect(303, `/auth/login?redirectTo=${encodeURIComponent(url.pathname)}`);
			error(404, 'Card not found');
		}
		throw e;
	}

	// Placement, for the breadcrumb. A loose card has none, and cascade flows
	// downward only — a link-shared card on a private board is readable while
	// its board is not, so an invisible container degrades to the boardless
	// crumb rather than failing the page.
	let board = null;
	let column = null;
	try {
		board = card.boardId ? getBoard(db, actor, card.boardId) : null;
		column = card.columnId ? getColumn(db, actor, card.columnId) : null;
	} catch (e) {
		if (!(e instanceof NotFoundError)) throw e;
	}

	const unit = household(db, actor);
	const canWrite = canWriteCard(db, unit, card);

	// ?feed= widens the activity window (server-rendered paging, no cursors).
	const feedLimit = Math.min(
		Math.max(Number(url.searchParams.get('feed')) || FEED_LIMIT, FEED_LIMIT),
		FEED_MAX
	);
	const feedRows = cardFeed(db, card.id, feedLimit + 1);

	const cardView = singleCardView(db, actor, card);
	const comments = listCardComments(db, actor, card.id).map(commentView);
	const attachments = listCardAttachments(db, actor, card.id).map(attachmentView);
	const feed = enrichFeed(db, actor, feedRows.slice(0, feedLimit)).map(feedItemView);

	// Anonymous payloads resolve only the principals and labels the page
	// actually renders — the full instance directory/palette is signed-in
	// material, not internet material.
	const principals = viewer
		? principalDirectory(listPrincipals(db))
		: principalDirectory(
				listPrincipalsById(db, [
					card.createdBy,
					doc.updatedBy,
					...cardView.assigneeIds,
					...comments.map((c) => c.authorId),
					...attachments.map((a) => a.createdBy),
					...feed.map((f) => f.actorId)
				])
			);
	const cardLabelIds = new Set(cardView.labelIds);
	const labels = Object.fromEntries(
		listLabels(db)
			.filter((l) => viewer !== null || cardLabelIds.has(l.id))
			.map((l) => [l.id, labelView(l)])
	);

	return {
		crumbs: (board
			? [
					{ label: 'Boards', href: routes.overview() },
					{ label: board.name, href: routes.board(board.id) },
					...(column ? [{ label: column.name, href: routes.board(board.id) }] : []),
					{ label: card.title }
				]
			: [{ label: 'Inbox', href: routes.overview() }, { label: card.title }]) satisfies Crumb[],
		card: cardView,
		doc: docView(doc),
		board: board ? { id: board.id, name: board.name } : null,
		column: column ? { id: column.id, name: column.name } : null,
		canWrite,
		canAdminister: canAdministerCard(db, unit, card),
		comments,
		attachments,
		feed,
		feedHasMore: feedRows.length > feedLimit,
		feedLimit,
		labels,
		principals,
		linkedDocs: listCardDocs(db, actor, card.id).map(linkedDocView),
		// Titles only, shipped with the load: the link menu opens instantly, and
		// GET /api/v1/docs would fetch full bodies for a list of names. The menu
		// is a signed-in write affordance, so others get an empty list.
		linkableDocs:
			viewer && canWrite
				? listDocs(db, actor).map((d) => ({ id: d.id, title: d.title ?? 'Untitled' }))
				: []
	};
};
