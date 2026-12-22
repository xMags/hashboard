/**
 * Whether a plan's progress is kept in a checklist of its own ("Garden: search
 * plan" beside "Garden: search checklist"). Only the checklist then shows a
 * figure: tick boxes left in the plan would be a second, conflicting one.
 *
 * `titles` holds every listed document's title in lower case.
 */
export function hasOwnChecklist(title: string | null, titles: ReadonlySet<string>): boolean {
	const own = title?.toLowerCase();
	const checklist = own?.replace(/\bplan$/, 'checklist');
	return checklist !== undefined && checklist !== own && titles.has(checklist);
}

export function titleSet(docs: readonly { title: string | null }[]): Set<string> {
	return new Set(docs.flatMap((doc) => (doc.title ? [doc.title.toLowerCase()] : [])));
}
