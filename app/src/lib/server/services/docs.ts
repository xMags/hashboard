import { and, desc, eq } from 'drizzle-orm';
import type { Db } from '../db/client';
import { attachments, docRevisions, docs } from '../db/schema';
import { ConflictError, ForbiddenError, NotFoundError, ValidationError } from '../errors';
import type { Visibility } from '../../types';
import {
	canAdminister,
	canReadDoc,
	canWriteDoc,
	docListedWhere,
	household,
	type Actor,
	type Doc
} from './access';
import { record } from './activity';
import { getBoard } from './boards';
import { removeBlob } from '../storage';

export type DocRevision = typeof docRevisions.$inferSelect;

// Another content save by the same author within this window updates their
// last revision in place instead of appending; history reads as editing
// sessions, not as one snapshot per autosave. Sliding: each save extends the
// session.
const REVISION_COALESCE_MS = 5 * 60 * 1000;

/** Standalone document; card docs are created by the cards service. */
export function createDoc(
	db: Db,
	actor: Actor,
	args: {
		title: string;
		boardId?: string;
		visibility?: Visibility;
		content?: string;
	}
): Doc {
	if (!args.title.trim()) throw new ValidationError('doc title must not be empty');
	if (args.boardId) getBoard(db, actor, args.boardId);
	return db.transaction((tx) => {
		const doc = tx
			.insert(docs)
			.values({
				kind: 'standalone',
				title: args.title,
				boardId: args.boardId ?? null,
				visibility: args.visibility ?? 'private',
				content: args.content ?? '',
				createdBy: actor.id,
				updatedBy: actor.id
			})
			.returning()
			.get();
		if (args.content) {
			tx.insert(docRevisions)
				.values({ docId: doc.id, version: 0, content: args.content, authorId: actor.id })
				.run();
		}
		record(tx, {
			actorId: actor.id,
			type: 'doc.created',
			boardId: doc.boardId,
			docId: doc.id
		});
		return doc;
	});
}

/** NotFound both for missing docs and docs the actor cannot read. */
export function getDoc(db: Db, actor: Actor, id: string): Doc {
	const doc = db.select().from(docs).where(eq(docs.id, id)).get();
	if (!doc || !canReadDoc(db, household(db, actor), doc)) throw new NotFoundError('doc');
	return doc;
}

/**
 * Read assert (NotFound) plus write assert (Forbidden) in one step. Write is
 * its own grant now: household, link-write, or a writable card that owns or
 * links the doc. Reading alone no longer edits.
 */
export function getDocForWrite(db: Db, actor: Actor, id: string): Doc {
	const doc = getDoc(db, actor, id);
	if (!canWriteDoc(db, household(db, actor), doc)) {
		throw new ForbiddenError('you cannot edit this document');
	}
	return doc;
}

/**
 * Autosave with optimistic concurrency: the client sends the version it
 * edited from. The check-and-increment is a single UPDATE: if zero rows
 * change, someone else saved first and the caller gets a ConflictError
 * carrying the current version. Every accepted save that changes content
 * snapshots the new state to doc_revisions.
 */
export function saveDoc(
	db: Db,
	actor: Actor,
	args: { id: string; baseVersion: number; content: string; title?: string }
): Doc {
	const doc = getDocForWrite(db, actor, args.id);
	if (doc.kind === 'standalone' && args.title !== undefined && !args.title.trim()) {
		throw new ValidationError('doc title must not be empty');
	}
	const contentChanged = args.content !== doc.content;
	const titleChanged = args.title !== undefined && args.title !== doc.title;
	if (!contentChanged && !titleChanged) return doc; // idempotent autosave no-op
	return db.transaction((tx) => {
		const updated = tx
			.update(docs)
			.set({
				content: args.content,
				version: args.baseVersion + 1,
				updatedBy: actor.id,
				...(titleChanged ? { title: args.title } : {})
			})
			.where(and(eq(docs.id, args.id), eq(docs.version, args.baseVersion)))
			.returning()
			.get();
		if (!updated) {
			const current = tx
				.select({ version: docs.version })
				.from(docs)
				.where(eq(docs.id, args.id))
				.get()!;
			throw new ConflictError('doc was modified by someone else', current.version);
		}
		if (contentChanged) {
			// docs.version above still bumps on EVERY accepted write; it is the
			// concurrency token behind the 409. Only the history is coarser.
			const last = tx
				.select()
				.from(docRevisions)
				.where(eq(docRevisions.docId, args.id))
				.orderBy(desc(docRevisions.version))
				.limit(1)
				.get();
			const now = new Date();
			const sameSession =
				last !== undefined &&
				last.authorId === actor.id &&
				now.getTime() - last.createdAt.getTime() < REVISION_COALESCE_MS;
			if (sameSession) {
				tx.update(docRevisions)
					.set({ version: updated.version, content: args.content, createdAt: now })
					.where(eq(docRevisions.id, last.id))
					.run();
			} else {
				tx.insert(docRevisions)
					.values({
						docId: args.id,
						version: updated.version,
						content: args.content,
						authorId: actor.id
					})
					.run();
			}
		}
		record(tx, {
			actorId: actor.id,
			type: 'doc.edited',
			boardId: updated.boardId,
			docId: args.id,
			data: { version: updated.version }
		});
		return updated;
	});
}

/** Standalone only (card docs inherit their card's), creator-household only. */
export function setDocVisibility(
	db: Db,
	actor: Actor,
	args: { id: string; visibility: Visibility }
): Doc {
	const doc = getDoc(db, actor, args.id);
	if (doc.kind !== 'standalone') {
		throw new ValidationError("a card doc has no visibility of its own; set the card's");
	}
	if (!canAdminister(household(db, actor), doc.createdBy)) {
		throw new ForbiddenError('only the creator can change visibility');
	}
	if (doc.visibility === args.visibility) return doc;
	return db.transaction((tx) => {
		const updated = tx
			.update(docs)
			.set({ visibility: args.visibility })
			.where(eq(docs.id, args.id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: 'doc.visibility_changed',
			boardId: updated.boardId,
			docId: args.id,
			data: { visibility: args.visibility }
		});
		return updated;
	});
}

/** Standalone docs listed for the household, optionally filtered to a board. */
export function listDocs(db: Db, actor: Actor, args: { boardId?: string } = {}): Doc[] {
	const unit = household(db, actor);
	if (args.boardId) getBoard(db, actor, args.boardId);
	return db
		.select()
		.from(docs)
		.where(and(docListedWhere(db, unit), args.boardId ? eq(docs.boardId, args.boardId) : undefined))
		.orderBy(desc(docs.updatedAt))
		.all();
}

/** The documents changed last, without their content: for a short list of links. */
export function listRecentDocs(db: Db, actor: Actor, limit: number) {
	return db
		.select({ id: docs.id, title: docs.title, boardId: docs.boardId })
		.from(docs)
		.where(docListedWhere(db, household(db, actor)))
		.orderBy(desc(docs.updatedAt))
		.limit(limit)
		.all();
}

export function listRevisions(db: Db, actor: Actor, docId: string): DocRevision[] {
	getDoc(db, actor, docId);
	return db
		.select()
		.from(docRevisions)
		.where(eq(docRevisions.docId, docId))
		.orderBy(desc(docRevisions.version))
		.all();
}

/** Standalone docs only; a card doc lives and dies with its card. */
export function deleteDoc(db: Db, actor: Actor, id: string): void {
	const doc = getDoc(db, actor, id);
	if (doc.kind !== 'standalone') {
		throw new ValidationError('card docs cannot be deleted directly; archive the card instead');
	}
	if (!canAdminister(household(db, actor), doc.createdBy)) {
		throw new ForbiddenError('only the creator can delete a doc');
	}
	// Attachment ROWS go by foreign-key cascade; their bytes have no such
	// mechanism, so collect the ids before the delete removes the only record of
	// which files were this doc's. Read here rather than through the attachments
	// service: that module imports this one for its access checks, and calling
	// back into it would make the pair a cycle. This is the only subject
	// deletion in the app; cards are archive-only.
	const blobIds = db
		.select({ id: attachments.id })
		.from(attachments)
		.where(eq(attachments.docId, id))
		.all()
		.map((row) => row.id);
	db.transaction((tx) => {
		record(tx, {
			actorId: actor.id,
			type: 'doc.deleted',
			boardId: doc.boardId,
			data: { docId: id, title: doc.title }
		});
		tx.delete(docs).where(eq(docs.id, id)).run();
	});
	// After the rows are gone, for the reason in storage.ts: a failed unlink
	// leaves garbage, the other order could leave a row whose file is missing.
	for (const blobId of blobIds) removeBlob(blobId);
}
