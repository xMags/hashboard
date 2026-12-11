/** How many of the tasks under one heading are ticked. */
export type TaskProgress = { done: number; total: number };

/** One step of a walk over a document, in document order. */
export type ProgressStep = { kind: 'heading'; level: number } | { kind: 'task'; checked: boolean };

/**
 * Checklist progress per heading.
 *
 * A heading's section runs until the next heading at the same level or above,
 * so it includes its subsections: "5. Checklist" counts every milestone's
 * tasks, and each milestone counts only its own. A nested sub-task counts like
 * any other task.
 *
 * Returns one entry per heading, in order; null where the section has no tasks
 * at all, so a heading over prose never claims "0 of 0 done".
 *
 * Shared by the read-only renderer (the outline served with the page) and the
 * editor (its live outline and the heading badges), so both count the same way.
 */
export function sectionProgress(steps: readonly ProgressStep[]): (TaskProgress | null)[] {
	const counts: TaskProgress[] = [];
	/** The headings whose sections are still open, outermost first. */
	const open: { level: number; index: number }[] = [];

	for (const step of steps) {
		if (step.kind === 'heading') {
			while (open.length && open[open.length - 1].level >= step.level) open.pop();
			open.push({ level: step.level, index: counts.length });
			counts.push({ done: 0, total: 0 });
			continue;
		}
		for (const { index } of open) {
			counts[index].total++;
			if (step.checked) counts[index].done++;
		}
	}

	return counts.map((count) => (count.total ? count : null));
}

/** The words a heading carries: "12 of 15 done". */
export function progressLabel({ done, total }: TaskProgress): string {
	return `${done} of ${total} done`;
}
