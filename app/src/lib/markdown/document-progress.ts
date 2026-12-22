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

/** "Next: M2.3 Playlist panel." after a summary line's count. */
const STATED_NEXT = /^\*\*\d+ of \d+ items done\b[^\n]*?\*\*\s*Next:\s*(.+?)(?:\.(?=\s|$)|$)/m;

const FENCED_CODE = /^(```|~~~)[\s\S]*?^\1/gm;
const FIRST_OPEN_TASK = /^\s*[-*+] \[ \]\s+(.+)$/m;

/**
 * What comes next in a checklist, in a few words; null when it doesn't say.
 *
 * The document's own "Next:" wins over its first open tick box, because work
 * is not always done in the order it was written down.
 */
export function nextStep(source: string): string | null {
	const stated = STATED_NEXT.exec(source)?.[1];
	if (stated) return plainText(stated);

	const task = FIRST_OPEN_TASK.exec(source.replace(FENCED_CODE, ''))?.[1];
	return task ? itemName(plainText(task)) : null;
}

/** An item's name without the explanation after it ("Playlist panel: a list of..."). */
function itemName(text: string): string | null {
	const name = text
		.replace(/^\d+[.)]?\s+/, '')
		.split(/:\s|\s\(|(?<=\D)\.\s/)[0]
		.trim();
	return /\p{L}/u.test(name) ? name : null;
}

function plainText(markdown: string): string {
	return markdown
		.replace(/\[([^\]]+)\]\([^)]*\)/g, '$1')
		.replace(/\*\*|`/g, '')
		.trim();
}
