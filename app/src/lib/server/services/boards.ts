import { and, desc, eq, isNotNull, isNull } from 'drizzle-orm';
import type { Db } from '../db/client';
import { boards } from '../db/schema';
import { ForbiddenError, NotFoundError, ValidationError } from '../errors';
import type { BoardIcon } from '../../board-icons';
import type { LabelColor } from '../../labels';
import type { Visibility } from '../../types';
import {
	boardListedWhere,
	canAdminister,
	canReadBoard,
	canWriteBoard,
	household,
	type Actor,
	type Board
} from './access';
import { record } from './activity';

/** How a board looks in lists; null puts either one back to automatic. */
type BoardLook = { icon?: BoardIcon | null; color?: LabelColor | null };

export function createBoard(
	db: Db,
	actor: Actor,
	args: { name: string; description?: string; visibility?: Visibility } & BoardLook
): Board {
	if (!args.name.trim()) throw new ValidationError('board name must not be empty');
	return db.transaction((tx) => {
		const board = tx
			.insert(boards)
			.values({
				name: args.name,
				description: args.description ?? null,
				icon: args.icon ?? null,
				color: args.color ?? null,
				// The SQL DEFAULT still says 'public' (changing it would rebuild
				// the table); the real default lives here.
				visibility: args.visibility ?? 'private',
				createdBy: actor.id
			})
			.returning()
			.get();
		record(tx, { actorId: actor.id, type: 'board.created', boardId: board.id });
		return board;
	});
}

/** NotFound both for missing boards and boards the actor cannot read. */
export function getBoard(db: Db, actor: Actor, id: string): Board {
	const board = db.select().from(boards).where(eq(boards.id, id)).get();
	if (!board || !canReadBoard(db, household(db, actor), board)) throw new NotFoundError('board');
	return board;
}

/** Read assert (NotFound) plus write assert (Forbidden) in one step. */
export function getBoardForWrite(db: Db, actor: Actor, id: string): Board {
	const board = getBoard(db, actor, id);
	if (!canWriteBoard(db, household(db, actor), board)) {
		throw new ForbiddenError('you cannot edit this board');
	}
	return board;
}

export function listBoards(db: Db, actor: Actor): Board[] {
	const unit = household(db, actor);
	return db
		.select()
		.from(boards)
		.where(and(isNull(boards.archivedAt), boardListedWhere(db, unit)))
		.orderBy(desc(boards.updatedAt))
		.all();
}

/** Archived boards, for the overview's archive section. Same listing rules. */
export function listArchivedBoards(db: Db, actor: Actor): Board[] {
	const unit = household(db, actor);
	return db
		.select()
		.from(boards)
		.where(and(isNotNull(boards.archivedAt), boardListedWhere(db, unit)))
		.orderBy(desc(boards.updatedAt))
		.all();
}

export function updateBoard(
	db: Db,
	actor: Actor,
	id: string,
	patch: { name?: string; description?: string | null; visibility?: Visibility } & BoardLook
): Board {
	const board = getBoardForWrite(db, actor, id);
	if (patch.name !== undefined && !patch.name.trim()) {
		throw new ValidationError('board name must not be empty');
	}
	if (patch.visibility !== undefined && patch.visibility !== board.visibility) {
		if (!canAdminister(household(db, actor), board.createdBy)) {
			throw new ForbiddenError('only the creator can change board visibility');
		}
	}
	return db.transaction((tx) => {
		const updated = tx.update(boards).set(patch).where(eq(boards.id, id)).returning().get()!;
		record(tx, { actorId: actor.id, type: 'board.updated', boardId: id, data: patch });
		return updated;
	});
}

export function archiveBoard(db: Db, actor: Actor, id: string): Board {
	return setArchived(db, actor, id, true);
}

export function unarchiveBoard(db: Db, actor: Actor, id: string): Board {
	return setArchived(db, actor, id, false);
}

function setArchived(db: Db, actor: Actor, id: string, archived: boolean): Board {
	const board = getBoard(db, actor, id);
	if (!canAdminister(household(db, actor), board.createdBy)) {
		throw new ForbiddenError('only the creator can archive a board');
	}
	return db.transaction((tx) => {
		const updated = tx
			.update(boards)
			.set({ archivedAt: archived ? new Date() : null })
			.where(eq(boards.id, id))
			.returning()
			.get()!;
		record(tx, {
			actorId: actor.id,
			type: archived ? 'board.archived' : 'board.unarchived',
			boardId: id
		});
		return updated;
	});
}
