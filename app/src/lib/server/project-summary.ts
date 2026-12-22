import { and, inArray, isNull } from 'drizzle-orm';
import { columnStage } from '$lib/board-columns';
import { documentProgress, nextStep } from '$lib/markdown/document-progress';
import type { ProjectSummary } from '$lib/types';
import { hasOwnChecklist, titleSet } from './checklists';
import type { Db } from './db/client';
import { cards, columns } from './db/schema';
import type { Board, Card, Doc } from './services/access';

/** Unfinished checklists a project shows; more would make its tile a list. */
const MAX_CHECKLISTS = 2;
/** What a project without checklists shows instead. */
const MAX_LATEST = 3;

/**
 * Where each project stands: its unfinished checklists, its cards by stage and
 * when it last changed. Projects with work left to do come first.
 *
 * Both arguments are lists the viewer was already given, so nothing here
 * checks access again: a listed board shows every card on it.
 */
export function projectSummaries(db: Db, boards: Board[], docs: Doc[]): ProjectSummary[] {
	const titles = titleSet(docs);
	const cardsByBoard = Map.groupBy(boardCards(db, boards), (card) => card.boardId);
	const docsByBoard = Map.groupBy(docs, (doc) => doc.boardId);
	const stages = columnStages(db, boards);

	const summaries = boards.map((board) =>
		summarise(board, cardsByBoard.get(board.id) ?? [], docsByBoard.get(board.id) ?? [])
	);
	return summaries.sort(byUnfinishedThenRecent);

	function summarise(board: Board, ownCards: Card[], ownDocs: Doc[]): ProjectSummary {
		const checklists = unfinishedChecklists(ownDocs, titles);
		const inStage = (stage: string) =>
			ownCards.filter((card) => stages.get(card.columnId ?? '') === stage).length;

		return {
			boardId: board.id,
			checklists,
			latest: checklists.length ? [] : latestItems(ownCards, ownDocs),
			doing: inStage('doing'),
			todo: inStage('todo'),
			cardCount: ownCards.length,
			docCount: ownDocs.length,
			changedAt: latestChange([board, ...ownCards, ...ownDocs]).toISOString()
		};
	}
}

function boardCards(db: Db, boards: Board[]): Card[] {
	return db
		.select()
		.from(cards)
		.where(and(inArray(cards.boardId, idsOf(boards)), isNull(cards.archivedAt)))
		.all();
}

/** Column id to stage, for the columns whose name says which one they are. */
function columnStages(db: Db, boards: Board[]) {
	const rows = db
		.select({ id: columns.id, name: columns.name })
		.from(columns)
		.where(and(inArray(columns.boardId, idsOf(boards)), isNull(columns.archivedAt)))
		.all();
	return new Map(rows.map((column) => [column.id, columnStage(column.name)]));
}

function unfinishedChecklists(docs: Doc[], titles: ReadonlySet<string>) {
	const checklists: ProjectSummary['checklists'] = [];

	for (const doc of newestFirst(docs)) {
		if (checklists.length === MAX_CHECKLISTS) break;
		if (isArchive(doc) || hasOwnChecklist(doc.title, titles)) continue;

		const progress = documentProgress(doc.content);
		if (!progress || progress.done === progress.total) continue;

		checklists.push({
			id: doc.id,
			title: titleInProject(doc.title),
			progress,
			next: nextStep(doc.content)
		});
	}
	return checklists;
}

function latestItems(ownCards: Card[], ownDocs: Doc[]): ProjectSummary['latest'] {
	return newestFirst([...ownCards, ...ownDocs])
		.slice(0, MAX_LATEST)
		.map((item) =>
			'kind' in item
				? { type: 'doc' as const, id: item.id, title: titleInProject(item.title) }
				: { type: 'card' as const, id: item.id, title: item.title }
		);
}

/** A kept old plan still has open tick boxes, but nobody is working on it. */
function isArchive(doc: Doc): boolean {
	return /\barchived?\b/i.test(doc.title ?? '');
}

/** "Garden: watering checklist" under Garden's own heading: no prefix needed. */
export function titleInProject(title: string | null): string {
	const short = (title ?? 'Untitled').replace(/^[^:]{2,30}:\s+(?=\S)/, '');
	return short[0].toUpperCase() + short.slice(1);
}

function byUnfinishedThenRecent(a: ProjectSummary, b: ProjectSummary): number {
	const byUnfinished = Number(b.checklists.length > 0) - Number(a.checklists.length > 0);
	return byUnfinished || b.changedAt.localeCompare(a.changedAt);
}

function newestFirst<T extends { updatedAt: Date }>(items: T[]): T[] {
	return items.toSorted((a, b) => b.updatedAt.getTime() - a.updatedAt.getTime());
}

function latestChange(items: { updatedAt: Date }[]): Date {
	return new Date(Math.max(...items.map((item) => item.updatedAt.getTime())));
}

function idsOf(boards: Board[]): string[] {
	return boards.map((board) => board.id);
}
