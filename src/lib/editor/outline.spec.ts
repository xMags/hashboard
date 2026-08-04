import { documentOutline } from '$lib/editor/outline';
import { parseMarkdown } from '$lib/markdown/from-markdown';
import { markdownOutline } from '$lib/markdown/render';
import { describe, expect, it } from 'vitest';

/**
 * One outline, derived twice. The server reads the stored markdown; the editor
 * reads the ProseMirror document it is showing, and stamps the ids the rail's
 * links land on. Different representations, different code paths — and the page
 * swaps between the two lists the moment the editor mounts, so a reader must
 * never be able to tell which one they are looking at. These tests hold the two
 * against each other rather than against a hand-written list.
 */
describe('document outline', () => {
	const idsAgree = (source: string) => {
		const fromEditor = documentOutline(parseMarkdown(source)).map((anchor) => anchor.id);
		const fromRail = markdownOutline(source).map((entry) => entry.id);
		return { fromEditor, fromRail };
	};

	it('spells ids the same as the outline rail', () => {
		const { fromEditor, fromRail } = idsAgree('# The contract\n\n## Why\n\n### How\n');
		expect(fromEditor).toEqual(['the-contract', 'why', 'how']);
		expect(fromEditor).toEqual(fromRail);
	});

	it('agrees on duplicate headings, which are only told apart by their order', () => {
		const { fromEditor, fromRail } = idsAgree('## Why\n\n## Why\n\n## Why\n');
		expect(fromEditor).toEqual(['why', 'why-2', 'why-3']);
		expect(fromEditor).toEqual(fromRail);
	});

	it('agrees on headings carrying inline markup, which the two sides see differently', () => {
		// The rail parses markdown source, the editor holds marks over plain text.
		// Backticks, emphasis and link syntax are exactly where those two
		// representations used to diverge.
		const { fromEditor, fromRail } = idsAgree(
			'## Why `git log` alone is misleading\n\n## A **bold** claim\n\n## [Home](/x) page\n'
		);
		expect(fromEditor).toEqual(['why-git-log-alone-is-misleading', 'a-bold-claim', 'home-page']);
		expect(fromEditor).toEqual(fromRail);
	});

	it('agrees on a heading nested inside a blockquote', () => {
		// A missed nested heading would not just lose one anchor: it would shift
		// every later duplicate suffix out of step with the rail.
		const { fromEditor, fromRail } = idsAgree('## Note\n\n> ## Note\n\n## Note\n');
		expect(fromEditor).toEqual(['note', 'note-2', 'note-3']);
		expect(fromEditor).toEqual(fromRail);
	});

	it('gives a heading with no sluggable text a stable id rather than an empty one', () => {
		const { fromEditor, fromRail } = idsAgree('## !!!\n\n## ???\n');
		expect(fromEditor).toEqual(['section', 'section-2']);
		expect(fromEditor).toEqual(fromRail);
	});

	it('reports each heading at a position the decoration can wrap', () => {
		const doc = parseMarkdown('# One\n\nbody\n\n## Two\n');
		const anchors = documentOutline(doc);
		expect(anchors).toHaveLength(2);
		for (const anchor of anchors) {
			const node = doc.nodeAt(anchor.pos);
			expect(node?.type.name).toBe('heading');
			expect(node?.nodeSize).toBe(anchor.size);
		}
	});

	it('carries the text and level the rail renders, matching the server entry for entry', () => {
		// The rail swaps from the server's list to this one on mount. If they
		// disagreed on text or level, that swap would visibly rewrite the rail.
		const source = '# Title\n\n## Why `git log` alone\n\n### Detail\n';
		expect(
			documentOutline(parseMarkdown(source)).map(({ id, text, level }) => ({ id, text, level }))
		).toEqual(markdownOutline(source));
	});
});
