/**
 * Heading ids.
 *
 * Two surfaces have to spell these identically or the outline rail is a list of
 * dead links: the server slugs the STORED markdown to build the rail's hrefs
 * (`renderMarkdown`), while the editor stamps ids onto the headings it actually
 * renders (`headingAnchors`), and the two never see the same representation of
 * a document — one has markdown-it tokens, the other a ProseMirror node. So the
 * algorithm lives here, once, and both sides feed it the heading's plain text
 * in document order.
 *
 * A slugger is stateful because uniqueness is: two "Why" headings in one
 * document become `why` and `why-2`, and which is which is decided purely by
 * the order they were handed over. Reuse one slugger per document, never one
 * per heading.
 */
export function createSlugger(): (text: string) => string {
	const used = new Set<string>();

	return (text: string) => {
		const base =
			text
				.toLowerCase()
				// Every run of non-letter, non-digit becomes one dash, so a heading
				// reads the same slugged whether its punctuation came from prose
				// ("Why `git log` alone") or from markdown syntax around it.
				.replace(/[^\p{L}\p{N}]+/gu, '-')
				.replace(/^-+|-+$/g, '') || 'section';
		let slug = base;
		for (let n = 2; used.has(slug); n++) slug = `${base}-${n}`;
		used.add(slug);
		return slug;
	};
}
