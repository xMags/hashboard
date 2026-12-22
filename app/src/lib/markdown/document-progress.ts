import { createMarkdownIt, isTaskChecked, isTaskItem } from './dialect';
import type { TaskProgress } from './task-progress';

/**
 * A summary line such as "**261 of 309 items done.**".
 *
 * Long checklists fold their finished milestones into a table, so the tick
 * boxes that are left no longer add up to the whole. A document that states its
 * own total is therefore believed over a count of its boxes.
 */
const STATED_PROGRESS = /^\*\*(\d+) of (\d+) items done\b/m;

/** Cheap test that spares documents without tick boxes a full parse. */
const MAY_HAVE_TASKS = /\[[ xX]\]/;

/** How far a whole document's checklist is; null when it has none. */
export function documentProgress(source: string): TaskProgress | null {
	return statedProgress(source) ?? countedProgress(source);
}

function statedProgress(source: string): TaskProgress | null {
	const match = STATED_PROGRESS.exec(source);
	if (!match) return null;

	const done = Number(match[1]);
	const total = Number(match[2]);
	const isPlausible = total > 0 && done <= total;
	return isPlausible ? { done, total } : null;
}

function countedProgress(source: string): TaskProgress | null {
	if (!MAY_HAVE_TASKS.test(source)) return null;

	const tasks = createMarkdownIt()
		.parse(source, {})
		.filter((token) => token.type === 'list_item_open' && isTaskItem(token));
	if (!tasks.length) return null;

	return { done: tasks.filter(isTaskChecked).length, total: tasks.length };
}
