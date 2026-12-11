import { schema } from '$lib/markdown/schema';
import { progressLabel } from '$lib/markdown/task-progress';
import type { Node as PMNode } from 'prosemirror-model';
import { Plugin, PluginKey } from 'prosemirror-state';
import { Decoration, DecorationSet } from 'prosemirror-view';
import { documentOutline } from './outline';

const focusKey = new PluginKey<boolean>('hb-focus');

/**
 * Tracks whether the editor has focus, so decorations that only make sense
 * while editing can switch themselves off. ProseMirror exposes
 * `view.hasFocus()`, but `decorations(state)` receives only the state, hence
 * keeping the flag in plugin state where it can be read from there.
 */
export function focusTracking(): Plugin<boolean> {
	return new Plugin<boolean>({
		key: focusKey,
		state: {
			init: () => false,
			apply: (tr, value) => tr.getMeta(focusKey) ?? value
		},
		props: {
			handleDOMEvents: {
				focus: (view) => {
					view.dispatch(view.state.tr.setMeta(focusKey, true));
					return false;
				},
				blur: (view) => {
					view.dispatch(view.state.tr.setMeta(focusKey, false));
					return false;
				}
			}
		}
	});
}

/**
 * The gutter marker: a 2px accent bar beside the block the caret is in.
 *
 * The design argues for this over a background highlight: a highlight fights
 * the prose it is supposed to be helping you read, while a marker in the
 * margin sits outside the text column entirely. `.here` and its `::before` are
 * already defined in app.css §12; this plugin only decides which block wears
 * the class.
 *
 * It hides itself when the editor is not focused, so a document you are merely
 * reading has no marker in it.
 */
export function caretBlockMarker(): Plugin {
	return new Plugin({
		props: {
			decorations(state) {
				if (!focusKey.getState(state)) return null;
				const $head = state.selection.$head;
				if ($head.depth === 0) return null;
				// depth 1 is the top-level block; a caret inside a nested list
				// still marks the outermost block, which is the unit the reader
				// perceives as "where I am".
				const pos = $head.before(1);
				const node = state.doc.nodeAt(pos);
				if (!node) return null;
				return DecorationSet.create(state.doc, [
					Decoration.node(pos, pos + node.nodeSize, { class: 'here' })
				]);
			}
		}
	});
}

/**
 * The document always ends in a paragraph.
 *
 * A code block is a textblock, so the caret can only ever be INSIDE it: a
 * document ending in one has no position after it, and the block becomes a
 * trap you cannot click or arrow your way out of. (Gap cursors do not help:
 * they exist only next to non-text blocks like tables.) Guaranteeing a final
 * paragraph gives every document a landing strip: clicking below the content
 * or arrowing down out of the block reaches it.
 *
 * Free at save time: an empty trailing paragraph serializes to nothing
 * (`serializeMarkdown` trims trailing newlines), so the invariant never shows
 * up in `docs.content` and the parse→pad→serialize round trip is a fixed
 * point. `createEditor` applies the same padding when it builds a state, since
 * appendTransaction only runs on dispatched transactions.
 */
export function trailingParagraph(): Plugin {
	return new Plugin({
		appendTransaction(_transactions, _oldState, state) {
			const last = state.doc.lastChild;
			if (!last || last.type === schema.nodes.paragraph) return null;
			return state.tr.insert(state.doc.content.size, schema.nodes.paragraph.create());
		}
	});
}

/**
 * Slug ids on the rendered headings, so the outline rail's links land.
 *
 * The rail is built server-side from the stored markdown and links to
 * `#the-slug`; the body of a document is not rendered HTML but a ProseMirror
 * document, whose headings carry no ids at all, so every entry in "On this
 * page" was a link to nowhere, and the observer that marks the current one
 * found nothing to watch.
 *
 * A DECORATION, not an attribute on the heading node. An attribute would be
 * document content: it would have to be parsed from markdown that does not
 * carry it, invented on the way in, and dropped on the way out, and a
 * transaction that rewrote ids as you typed would mark a clean document dirty
 * and churn `docs.version`. Decorations are view-only, so serialization, the
 * autosave pipeline and the `.md` rendition never see them.
 *
 * Rebuilt whole on every document change, like codeHighlight and for the same
 * reason: it is a walk over a document that is a spec, not a source tree.
 * Ordering matters: the duplicate suffixes in `why` / `why-2` are assigned in
 * document order, which is the order the server assigned them too.
 */
export function headingAnchors(): Plugin<DecorationSet> {
	return new Plugin<DecorationSet>({
		state: {
			init: (_, state) => buildAnchors(state.doc),
			apply: (tr, set) => (tr.docChanged ? buildAnchors(tr.doc) : set)
		},
		props: {
			decorations(state) {
				return this.getState(state);
			}
		}
	});
}

function buildAnchors(doc: PMNode): DecorationSet {
	const decorations: Decoration[] = [];
	for (const anchor of documentOutline(doc)) {
		decorations.push(Decoration.node(anchor.pos, anchor.pos + anchor.size, { id: anchor.id }));
		// Checklist progress rides on the same walk: a quiet "12 of 15 done" at
		// the end of any heading whose section holds tasks. A widget, so it is
		// never document content: not saved, not in the `.md` rendition, not in
		// the heading's slug, and the caret steps over it.
		if (!anchor.tasks) continue;
		const label = progressLabel(anchor.tasks);
		decorations.push(
			Decoration.widget(anchor.pos + anchor.size - 1, () => taskBadge(label), {
				side: 1,
				ignoreSelection: true,
				// Same key, same DOM: ProseMirror reuses the node instead of
				// redrawing every badge on every keystroke.
				key: `progress:${label}`
			})
		);
	}
	return DecorationSet.create(doc, decorations);
}

function taskBadge(label: string): HTMLElement {
	const badge = document.createElement('span');
	badge.className = 'taskprogress';
	badge.contentEditable = 'false';
	badge.textContent = label;
	return badge;
}

/**
 * Placeholder text on an empty document. Styled by `.ProseMirror p.is-empty`
 * in app.css §14, which reads the text out of the data attribute so the string
 * stays here rather than in CSS.
 */
export function placeholder(text: string): Plugin {
	return new Plugin({
		props: {
			decorations(state) {
				const { doc } = state;
				const empty =
					doc.childCount === 1 &&
					doc.firstChild?.type.name === 'paragraph' &&
					doc.firstChild.content.size === 0;
				if (!empty) return null;
				return DecorationSet.create(doc, [
					Decoration.node(0, doc.firstChild!.nodeSize, {
						class: 'is-empty',
						'data-placeholder': text
					})
				]);
			}
		}
	});
}
