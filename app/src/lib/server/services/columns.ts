import { and, asc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { columns } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import { posBetween, posBetweenNeighbors } from '../pos';
import { canAdminister, household, type Actor } from './access';
import { record } from './activity';
import { getBoard, getBoardForWrite } from './boards';

export type Column = typeof columns.$inferSelect;

export function createColumn(
	db: Db,
	actor: Actor,
	args: { boardId: string; name: string }
): Column {
	if (!args.name.trim()) throw new ValidationError('column name must not be empty');
	getBoardForWrite(db, actor, args.boardId); // structure edits need board write
	return db.transaction((tx) => {
		const last = tx
			.select({ pos: columns.pos })
			.from(columns)
			.where(eq(columns.boardId, args.boardId))
			.orderBy(asc(columns.pos))
			.all()
			.at(-1);
		const column = tx
			.insert(columns)
			.values({ boardId: args.boardId, name: args.name, pos: posBetween(last?.pos ?? null, null) })
			.returning()
			.get();
		record(tx, {
			actorId: actor.id,
			type: 'column.created',
			boardId: args.boardId,
			data: { columnId: column.id }
		});
		return column;
	});
}

export function getColumn(db: Db, actor: Actor, id: string): Column {
	const column = db.select().from(columns).where(eq(columns.id, id)).get();
	if (!column) throw new NotFoundError('column');
	getBoard(db, actor, column.boardId); // NotFound if the board is invisible
	return column;
}

export function listColumns(db: Db, actor: Actor, boardId: string): Column[] {
	getBoard(db, actor, boardId);
	return db
		.select()
		.from(columns)
		.where(and(eq(columns.boardId, boardId), isNull(columns.archivedAt)))
		.orderBy(asc(columns.pos))
		.all();
}

export function renameColumn(db: Db, actor: Actor, id: string, name: string): Column {
	if (!name.trim()) throw new ValidationError('column name must not be empty');
	const column = getColumn(db, actor, id);
	getBoardForWrite(db, actor, column.boardId);
	return db.transaction((tx) => {
		const updated = tx.update(columns).set({ name }).where(eq(columns.id, id)).returning().get()!;
		record(tx, {
			actorId: actor.id,
			type: 'column.renamed',
			boardId: column.boardId,
			data: { columnId: id, name }
		});
		return updated;
	});
}

/** Reorder within the board: place between prev and next (either may be null). */
export function moveColumn(
	db: Db,
	actor: Actor,
	id: string,
	args: { prevId?: string | null; nextId?: string | null }
): Column {
	const column = getColumn(db, actor, id);
	getBoardForWrite(db, actor, column.boardId);
	const neighbor = (nid: string | null | undefined): Column | null => {
		if (!nid) return null;
		const n = db.select().from(columns).where(eq(columns.id, nid)).get();
		if (!n || n.boardId !== column.boardId) {
			throw new ValidationError('neighbor column is not on the same board');
		}
		return n;
	};
	const pos = posBetweenNeighbors(
		neighbor(args.prevId)?.pos ?? null,
		neighbor(args.nextId)?.pos ?? null
	);
	return db.transaction((tx) => {
		const updated = tx.update(columns).set({ pos }).where(eq(columns.id, id)).returning().get()!;
		record(tx, {
			actorId: actor.id,
			type: 'column.moved',
			boardId: column.boardId,
			data: { columnId: id }
		});
		return updated;
	});
}

export function archiveColumn(db: Db, actor: Actor, id: string): Column {
	return setArchived(db, actor, id, true);
}

export function unarchiveColumn(db: Db, actor: Actor, id: string): Column {
	return setArchived(db, actor, id, false);
}

function setArchived(db: Db, actor: Actor, id: string, archived: boolean): Column {
	const column = getColumn(db, actor, id);
	const board = getBoard(db, actor, column.boardId);
	if (!canAdminister(household(db, actor), board.createdBy)) {
		throw new ForbiddenError('only the board creator can archive a column');
	}
	return db.transaction((tx) => {
		const updated = tx
			.update(columns)
			.set({ archivedAt: archived ? new Date() : null })
			.where(eq(columns.id, id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: archived ? 'column.archived' : 'column.unarchived',
			boardId: column.boardId,
			data: { columnId: id }
		});
		return updated;
	});
}

/** The board's archived columns, for the archive panel. */
export function listArchivedColumns(db: Db, actor: Actor, boardId: string): Column[] {
	getBoard(db, actor, boardId);
	return db
		.select()
		.from(columns)
		.where(and(eq(columns.boardId, boardId), isNotNull(columns.archivedAt)))
		.orderBy(asc(columns.pos))
		.all();
}
