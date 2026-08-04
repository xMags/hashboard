import { markdownExcerpt } from '$lib/markdown/render';
import type { Crumb } from '$lib/routes';
import { db } from '$lib/server/db';
import { actorOrRedirect } from '$lib/server/guard';
import { listDocs } from '$lib/server/services/docs';
import { listPrincipals } from '$lib/server/services/principals';
import { principalDirectory } from '$lib/server/views';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ locals }) => {
	const actor = actorOrRedirect(locals);

	return {
		crumbs: [{ label: 'Documents' }] satisfies Crumb[],
		// Excerpts rather than whole bodies: a list of forty documents should
		// not ship forty full markdown documents to render forty subtitles.
		docs: listDocs(db, actor).map((doc) => ({
			id: doc.id,
			title: doc.title ?? 'Untitled',
			excerpt: markdownExcerpt(doc.content, 120),
			version: doc.version,
			visibility: doc.visibility,
			updatedBy: doc.updatedBy,
			updatedAt: doc.updatedAt.toISOString()
		})),
		principals: principalDirectory(listPrincipals(db))
	};
};
