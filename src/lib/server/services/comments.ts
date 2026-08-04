import { asc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { cards, comments, docs } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { canAdminister, canAdministerCard, household, type Actor } from './access';
import { record } from './activity';
import { getCard, getCardForWrite } from './cards';
import { getDoc, getDocForWrite } from './docs';

export type Comment = typeof comments.$inferSelect;

/** Comment on exactly one of a card or a doc; commenting is a WRITE on the subject. */
export function addComment(
	db: Db,
	actor: Actor,
	args: { cardId?: string; docId?: string; body: string }
): Comment {
	if (!args.body.trim()) throw new ValidationError('comment body must not be empty');
	if (!args.cardId === !args.docId) {
		throw new ValidationError('comment must target exactly one of cardId or docId');
	}
	const card = args.cardId ? getCardForWrite(db, actor, args.cardId) : null;
	if (args.docId) getDocForWrite(db, actor, args.docId);
	return db.transaction((tx) => {
		const comment = tx
			.insert(comments)
			.values({
				cardId: args.cardId ?? null,
				docId: args.docId ?? null,
				authorId: actor.id,
				body: args.body
			})
			.returning()
			.get();
		record(tx, {
			actorId: actor.id,
			type: 'comment.added',
			boardId: card?.boardId ?? null,
			cardId: args.cardId ?? null,
			docId: args.docId ?? null
		});
		return comment;
	});
}

export function listCardComments(db: Db, actor: Actor, cardId: string): Comment[] {
	getCard(db, actor, cardId);
	return db
		.select()
		.from(comments)
		.where(eq(comments.cardId, cardId))
		.orderBy(asc(comments.createdAt))
		.all();
}

export function listDocComments(db: Db, actor: Actor, docId: string): Comment[] {
	getDoc(db, actor, docId);
	return db
		.select()
		.from(comments)
		.where(eq(comments.docId, docId))
		.orderBy(asc(comments.createdAt))
		.all();
}

/**
 * Author-household, or the SUBJECT's administrator (moderation): the creator
 * of a card or doc may remove any comment on it. The moderation leg is also
 * the only path by which a Guest comment ever gets deleted — Guest's
 * household is empty, so no one is ever "the author" of an anonymous comment.
 * Raw subject fetches on purpose: the moderator's administer right IS the
 * access, and an author may delete their comment on a subject they can no
 * longer read.
 */
export function deleteComment(db: Db, actor: Actor, id: string): void {
	const comment = db.select().from(comments).where(eq(comments.id, id)).get();
	if (!comment) throw new NotFoundError('comment');
	const unit = household(db, actor);
	if (!unit.includes(comment.authorId) && !administersSubject(db, unit, comment)) {
		throw new ForbiddenError("only the author or the subject's creator can delete a comment");
	}
	db.delete(comments).where(eq(comments.id, id)).run();
}

function administersSubject(db: Db, unit: string[], comment: Comment): boolean {
	if (comment.cardId) {
		const card = db.select().from(cards).where(eq(cards.id, comment.cardId)).get();
		return card !== undefined && canAdministerCard(db, unit, card);
	}
	if (!comment.docId) return false;
	const doc = db.select().from(docs).where(eq(docs.id, comment.docId)).get();
	if (!doc) return false;
	if (doc.kind === 'card') {
		const card = db.select().from(cards).where(eq(cards.docId, doc.id)).get();
		return card !== undefined && canAdministerCard(db, unit, card);
	}
	return canAdminister(unit, doc.createdBy);
}
