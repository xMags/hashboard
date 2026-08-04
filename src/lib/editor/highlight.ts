import { fenceLanguage, highlightSpans } from '$lib/markdown/highlight';
import { schema } from '$lib/markdown/schema';
import type { Node as PMNode } from 'prosemirror-model';
import { Plugin } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';

/**
 * Syntax highlighting inside the editor.
 *
 * A code block's content is plain text to ProseMirror, so colour has to come
 * from inline decorations — the document itself is never touched, which is
 * what keeps highlighting invisible to serialization and autosave. The spans
 * come from the same lowlight parse the read-only renderer uses, so a block
 * looks identical while being edited and once rendered.
 *
 * Decorations are rebuilt from scratch on every document change rather than
 * incrementally per block: documents here are card descriptions and specs, not
 * source files, and re-highlighting all of one costs well under a millisecond.
 * Revisit only if a profile ever says otherwise.
 */
export function codeHighlight(): Plugin<DecorationSet> {
	return new Plugin<DecorationSet>({
		state: {
			init: (_, state) => build(state.doc),
			apply: (tr, set) => (tr.docChanged ? build(tr.doc) : set)
		},
		props: {
			decorations(state) {
				return this.getState(state);
			}
		}
	});
}

function build(doc: PMNode): DecorationSet {
	const decorations: Decoration[] = [];
	doc.descendants((node, pos) => {
		if (node.type !== schema.nodes.code_block) return true;
		const lang = fenceLanguage(node.attrs.params as string);
		if (lang === null) return false;
		// +1 steps over the node boundary: decoration positions are in document
		// coordinates, span offsets are in code-text coordinates.
		for (const span of highlightSpans(node.textContent, lang)) {
			decorations.push(
				Decoration.inline(pos + 1 + span.from, pos + 1 + span.to, { class: span.className })
			);
		}
		return false;
	});
	return DecorationSet.create(doc, decorations);
}
