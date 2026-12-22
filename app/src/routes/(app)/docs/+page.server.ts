import { dayPeriod } from '$lib/format';
import { documentProgress } from '$lib/markdown/document-progress';
import type { Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { actorOrRedirect } from '$lib/server/guard';
import { listDocs } from '$lib/server/services/docs';
import { listPrincipals } from '$lib/server/services/principals';
import { principalDirectory } from '$lib/server/views';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);
	const docs = listDocs(db, actor);
	const titles = new Set(docs.map((doc) => doc.title?.toLowerCase()));

	return {
		crumbs: [{ label: 'Documents' }] satisfies Crumb[],
		// Progress rather than whole bodies: a list of forty documents should not
		// ship forty full markdown documents to draw forty small bars.
		docs: docs.map((doc) => ({
			id: doc.id,
			title: doc.title ?? 'Untitled',
			boardId: doc.boardId,
			progress: hasOwnChecklist(doc.title, titles) ? null : documentProgress(doc.content),
			// By the server's clock; the page redoes it by the viewer's.
			period: dayPeriod(doc.updatedAt),
			version: doc.version,
			visibility: doc.visibility,
			updatedBy: doc.updatedBy,
			updatedAt: doc.updatedAt.toISOString()
		})),
		principals: principalDirectory(listPrincipals(db))
	};
};

/**
 * Whether a plan's progress is kept in a checklist of its own ("Halo: search
 * plan" beside "Halo: search checklist"). Only the checklist then shows a
 * figure: tick boxes left in the plan would be a second, conflicting one.
 */
function hasOwnChecklist(title: string | null, titles: Set<string | undefined>): boolean {
	const checklistTitle = title?.toLowerCase().replace(/\bplan$/, 'checklist');
	return checklistTitle !== title?.toLowerCase() && titles.has(checklistTitle);
}
