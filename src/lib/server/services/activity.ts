import { desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { activity } from '../db/schema';

export type ActivityType =
	| 'board.created'
	| 'board.updated'
	| 'board.archived'
	| 'board.unarchived'
	| 'column.created'
	| 'column.renamed'
	| 'column.moved'
	| 'column.archived'
	| 'column.unarchived'
	| 'card.created'
	| 'card.updated'
	| 'card.moved'
	| 'card.archived'
	| 'card.unarchived'
	| 'card.assigned'
	| 'card.unassigned'
	| 'card.labeled'
	| 'card.unlabeled'
	| 'card.doc_linked'
	| 'card.doc_unlinked'
	| 'doc.created'
	| 'doc.edited'
	| 'doc.visibility_changed'
	| 'doc.deleted'
	| 'comment.added'
	| 'attachment.added'
	| 'attachment.removed'
	// Object-less: an agent is a principal, not a board/card/doc, so these
	// carry its id in `data` and reach only the acting household's feed.
	| 'agent.disabled'
	| 'agent.enabled';

export type ActivityEntry = {
	actorId: string;
	type: ActivityType;
	boardId?: string | null;
	cardId?: string | null;
	docId?: string | null;
	data?: unknown;
};

/** Append an event. Call inside the same transaction as the mutation it records. */
export function record(db: Db, entry: ActivityEntry): void {
	db.insert(activity)
		.values({
			actorId: entry.actorId,
			type: entry.type,
			boardId: entry.boardId ?? null,
			cardId: entry.cardId ?? null,
			docId: entry.docId ?? null,
			data: entry.data ?? null
		})
		.run();
}

// Feed queries assert access on the container in the calling service (they
// need board/card/doc fetches, which live there); these are raw reads.
export function boardFeed(db: Db, boardId: string, limit = 50) {
	return db
		.select()
		.from(activity)
		.where(eq(activity.boardId, boardId))
		.orderBy(desc(activity.createdAt))
		.limit(limit)
		.all();
}

export function cardFeed(db: Db, cardId: string, limit = 50) {
	return db
		.select()
		.from(activity)
		.where(eq(activity.cardId, cardId))
		.orderBy(desc(activity.createdAt))
		.limit(limit)
		.all();
}

export function docFeed(db: Db, docId: string, limit = 50) {
	return db
		.select()
		.from(activity)
		.where(eq(activity.docId, docId))
		.orderBy(desc(activity.createdAt))
		.limit(limit)
		.all();
}
