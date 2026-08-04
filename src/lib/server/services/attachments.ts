import { asc, eq } from 'drizzle-orm';
import { GUEST_PRINCIPAL_ID } from '../../constants';
import type { Db } from '../db/client';
import { attachments, cards, docs } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { removeBlob, sha256Of, writeBlob } from '../storage';
import {
	GUEST_MAX_UPLOAD_BYTES,
	maxUploadBytes,
	resolveContentType,
	sanitizeFilename
} from '../uploads';
import { canAdminister, canAdministerCard, household, type Actor } from './access';
import { record } from './activity';
import { getCard, getCardForWrite } from './cards';
import { getDoc, getDocForWrite } from './docs';

export type Attachment = typeof attachments.$inferSelect;

/**
 * Files attached to a card or a standalone document.
 *
 * An attachment carries no visibility of its own — the subject's is
 * authoritative, exactly as a card description doc's is its card's. So the
 * rules here are all restatements of the subject's:
 *
 *   read     → the subject's read     (getCard / getDoc)
 *   upload   → the subject's write    (getCardForWrite / getDocForWrite)
 *   delete   → uploader's household, OR the subject's administrator
 *
 * That last one is the moderation leg, copied from `deleteComment` for the
 * same reason: Guest's household is empty, so nobody is ever "the author" of
 * an anonymous upload and only the subject's owner can clear it away.
 *
 * Listed predicates deliberately do not appear. Attachments are not a
 * discovery surface — they are only ever reached through a subject the caller
 * already presented — so there is no list for a `link-*` id to leak into.
 */

/** Bytes an actor may upload in one file. Guest is capped far lower. */
function uploadCeiling(actor: Actor): number {
	return actor.id === GUEST_PRINCIPAL_ID ? GUEST_MAX_UPLOAD_BYTES : maxUploadBytes();
}

export function addAttachment(
	db: Db,
	actor: Actor,
	args: { cardId?: string; docId?: string; filename: string; bytes: Uint8Array }
): Attachment {
	if (!args.cardId === !args.docId) {
		throw new ValidationError('an attachment must target exactly one of cardId or docId');
	}
	if (args.bytes.byteLength === 0) throw new ValidationError('the file is empty');
	const ceiling = uploadCeiling(actor);
	if (args.bytes.byteLength > ceiling) {
		throw new ValidationError(
			`the file is larger than the ${Math.floor(ceiling / (1024 * 1024))} MB limit`
		);
	}

	// Uploading is a WRITE on the subject, like commenting.
	const card = args.cardId ? getCardForWrite(db, actor, args.cardId) : null;
	const doc = args.docId ? getDocForWrite(db, actor, args.docId) : null;
	// A card's description is the card's body, so a file that lands in it
	// belongs to the CARD. Without this the same card would show two attachment
	// lists — its own and its description's — that no rule keeps in agreement.
	// Service-enforced because a CHECK cannot read `docs.kind` from here.
	if (doc && doc.kind !== 'standalone') {
		throw new ValidationError(
			'a card description cannot hold attachments; attach to the card itself'
		);
	}

	const filename = sanitizeFilename(args.filename);
	const contentType = resolveContentType(filename);
	const sha256 = sha256Of(args.bytes);
	const id = crypto.randomUUID();

	// File first, row second — see storage.ts. An interruption here costs an
	// unreferenced file; the other order would cost a row that promises bytes
	// nobody can fetch.
	writeBlob(id, args.bytes);

	return db.transaction((tx) => {
		const attachment = tx
			.insert(attachments)
			.values({
				id,
				cardId: args.cardId ?? null,
				docId: args.docId ?? null,
				filename,
				contentType,
				size: args.bytes.byteLength,
				sha256,
				createdBy: actor.id
			})
			.returning()
			.get();
		record(tx, {
			actorId: actor.id,
			type: 'attachment.added',
			boardId: card?.boardId ?? doc?.boardId ?? null,
			cardId: args.cardId ?? null,
			docId: args.docId ?? null,
			data: { attachmentId: attachment.id, filename }
		});
		return attachment;
	});
}

/**
 * One attachment, with the subject's read asserted.
 *
 * NotFound is reported as the ATTACHMENT's, never the subject's: answering
 * "card not found" to a request for an attachment would confirm which of the
 * two the caller failed to reach.
 */
export function getAttachment(db: Db, actor: Actor, id: string): Attachment {
	const attachment = db.select().from(attachments).where(eq(attachments.id, id)).get();
	if (!attachment) throw new NotFoundError('attachment');
	try {
		if (attachment.cardId) getCard(db, actor, attachment.cardId);
		else if (attachment.docId) getDoc(db, actor, attachment.docId);
	} catch (e) {
		if (e instanceof NotFoundError) throw new NotFoundError('attachment');
		throw e;
	}
	return attachment;
}

export function listCardAttachments(db: Db, actor: Actor, cardId: string): Attachment[] {
	getCard(db, actor, cardId);
	return db
		.select()
		.from(attachments)
		.where(eq(attachments.cardId, cardId))
		.orderBy(asc(attachments.createdAt))
		.all();
}

export function listDocAttachments(db: Db, actor: Actor, docId: string): Attachment[] {
	getDoc(db, actor, docId);
	return db
		.select()
		.from(attachments)
		.where(eq(attachments.docId, docId))
		.orderBy(asc(attachments.createdAt))
		.all();
}

/**
 * Uploader's household, or the subject's administrator (moderation).
 *
 * Raw subject fetches on purpose, exactly as in `deleteComment`: the
 * moderator's administer right IS the access, and an uploader may remove their
 * own file from a subject they can no longer read.
 */
export function deleteAttachment(db: Db, actor: Actor, id: string): void {
	const attachment = db.select().from(attachments).where(eq(attachments.id, id)).get();
	if (!attachment) throw new NotFoundError('attachment');
	const unit = household(db, actor);
	if (!unit.includes(attachment.createdBy) && !administersSubject(db, unit, attachment)) {
		throw new ForbiddenError("only the uploader or the subject's creator can remove a file");
	}

	const boardId = subjectBoardId(db, attachment);
	db.transaction((tx) => {
		tx.delete(attachments).where(eq(attachments.id, id)).run();
		record(tx, {
			actorId: actor.id,
			type: 'attachment.removed',
			boardId,
			cardId: attachment.cardId,
			docId: attachment.docId,
			data: { attachmentId: attachment.id, filename: attachment.filename }
		});
	});
	// Row first, bytes after: a failed unlink leaves garbage on disk, where the
	// other order could leave a row whose file is already gone.
	removeBlob(attachment.id);
}

function subjectBoardId(db: Db, attachment: Attachment): string | null {
	if (attachment.cardId) {
		const card = db.select().from(cards).where(eq(cards.id, attachment.cardId)).get();
		return card?.boardId ?? null;
	}
	if (!attachment.docId) return null;
	const doc = db.select().from(docs).where(eq(docs.id, attachment.docId)).get();
	return doc?.boardId ?? null;
}

function administersSubject(db: Db, unit: string[], attachment: Attachment): boolean {
	if (attachment.cardId) {
		const card = db.select().from(cards).where(eq(cards.id, attachment.cardId)).get();
		return card !== undefined && canAdministerCard(db, unit, card);
	}
	if (!attachment.docId) return false;
	const doc = db.select().from(docs).where(eq(docs.id, attachment.docId)).get();
	return doc !== undefined && canAdminister(unit, doc.createdBy);
}
