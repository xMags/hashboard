import { markdownOutline } from '$lib/markdown/render';
import { routes, type Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { NotFoundError } from '$lib/server/errors';
import { viewerOrGuest } from '$lib/server/guard';
import { canAdminister, canWriteDoc, household } from '$lib/server/services/access';
import { docFeed } from '$lib/server/services/activity';
import { getCardForDoc } from '$lib/server/services/cards';
import { listDocComments } from '$lib/server/services/comments';
import { getDoc, listRevisions } from '$lib/server/services/docs';
import { enrichFeed } from '$lib/server/services/feed';
import { listDocCards } from '$lib/server/services/links';
import { listDocAttachments } from '$lib/server/services/attachments';
import { listPrincipals, listPrincipalsById } from '$lib/server/services/principals';
import {
	attachmentView,
	commentView,
	docView,
	feedItemView,
	principalDirectory
} from '$lib/server/views';
import { error, redirect } from '@sveltejs/kit';
import type { PageServerLoad } from './$types';

const FEED_LIMIT = 30;
const FEED_MAX = 500;

export const load: PageServerLoad = ({ locals, params, url }) => {
	// Link-shareable page: anonymous visitors run as Guest (see cards/[id]).
	const viewer = locals.actor;
	const actor = viewerOrGuest(locals);

	let doc;
	try {
		doc = getDoc(db, actor, params.id);
	} catch (e) {
		if (e instanceof NotFoundError) {
			if (!viewer) redirect(303, `/auth/login?redirectTo=${encodeURIComponent(url.pathname)}`);
			error(404, 'Document not found');
		}
		throw e;
	}

	// A card's description is a doc, and its own URL is legitimate — the
	// rendition layer serves it. But a human wants the card around it, so send
	// them there rather than opening a headless editor with no metadata.
	if (doc.kind === 'card') {
		const card = getCardForDoc(db, actor, doc.id);
		if (card) redirect(303, routes.card(card.id));
	}

	const revisions = listRevisions(db, actor, doc.id);
	const unit = household(db, actor);

	// ?feed= widens the activity window (server-rendered paging, no cursors).
	const feedLimit = Math.min(
		Math.max(Number(url.searchParams.get('feed')) || FEED_LIMIT, FEED_LIMIT),
		FEED_MAX
	);
	const feedRows = docFeed(db, doc.id, feedLimit + 1);
	const comments = listDocComments(db, actor, doc.id).map(commentView);
	const attachments = listDocAttachments(db, actor, doc.id).map(attachmentView);
	const feed = enrichFeed(db, actor, feedRows.slice(0, feedLimit)).map(feedItemView);

	// Anonymous payloads resolve only the principals the page renders.
	const principals = viewer
		? principalDirectory(listPrincipals(db))
		: principalDirectory(
				listPrincipalsById(db, [
					doc.createdBy,
					doc.updatedBy,
					...revisions.map((r) => r.authorId),
					...comments.map((c) => c.authorId),
					...attachments.map((a) => a.createdBy),
					...feed.map((f) => f.actorId)
				])
			);

	return {
		crumbs: [
			{ label: 'Documents', href: routes.docs() },
			{ label: doc.title ?? 'Untitled' }
		] satisfies Crumb[],
		doc: docView(doc),
		outline: markdownOutline(doc.content),
		// All of them: four small columns each, and the rail expands in place
		// rather than paying for a second round trip to show the rest.
		revisions: revisions.map((r) => ({
			version: r.version,
			authorId: r.authorId,
			createdAt: r.createdAt.toISOString()
		})),
		revisionTotal: revisions.length,
		canWrite: canWriteDoc(db, unit, doc),
		canAdminister: canAdminister(unit, doc.createdBy),
		linkedCards: listDocCards(db, actor, doc.id),
		comments,
		attachments,
		feed,
		feedHasMore: feedRows.length > feedLimit,
		feedLimit,
		principals
	};
};
