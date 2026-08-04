import { schema } from '$lib/markdown/schema';
import {
	baseKeymap,
	chainCommands,
	exitCode,
	setBlockType,
	toggleMark
} from 'prosemirror-commands';
import { redo, undo } from 'prosemirror-history';
import { keymap } from 'prosemirror-keymap';
import { liftListItem, sinkListItem, splitListItem } from 'prosemirror-schema-list';
import { TextSelection, type Command, type Plugin } from 'prosemirror-state';
import { undoInputRule } from './input-rules';

/**
 * ```` ```lang ```` + Enter → a fenced code block.
 *
 * The input rule in input-rules.ts already does this for ```` ```lang ```` +
 * SPACE, but input rules only run on typed text and Enter is a keydown — so
 * the completion everyone actually tries (three backticks, Enter) never
 * reached it. This command is that missing half: a paragraph holding exactly
 * a fence marker converts in place, and the marker's info string becomes the
 * block's language — which is how a language is chosen; there is no picker.
 */
const fenceOnEnter: Command = (state, dispatch) => {
	const { $head, empty } = state.selection;
	if (!empty || $head.parent.type !== schema.nodes.paragraph) return false;
	// Caret at the end of the marker, nothing after it.
	if ($head.parentOffset !== $head.parent.content.size) return false;
	const match = /^```([a-zA-Z0-9+#._-]*)$/.exec($head.parent.textContent);
	if (!match) return false;
	const start = $head.start();
	const tr = state.tr
		.delete(start, start + $head.parent.content.size)
		.setBlockType(start, start, schema.nodes.code_block, { params: match[1] ?? '' });
	dispatch?.(tr.scrollIntoView());
	return true;
};

/**
 * ArrowUp out of a code block that opens the document.
 *
 * The trailingParagraph plugin guarantees a landing strip BELOW a trailing
 * code block, but a document that STARTS with one has the mirror problem: no
 * caret position exists above it, and unlike a heading there is no way to
 * split your way out. A standing first-paragraph invariant would be the wrong
 * mirror — most documents open with a heading, and each would grow a visible
 * empty line — so the escape is on demand instead: ArrowUp on the block's
 * first line inserts a paragraph above and moves the caret into it. Left
 * empty, that paragraph serializes to nothing (see serializeMarkdown).
 */
const escapeLeadingCodeBlock: Command = (state, dispatch) => {
	const { $head, empty } = state.selection;
	if (!empty || $head.parent.type !== schema.nodes.code_block) return false;
	// The block must be the document's first child, the caret on its first line.
	if ($head.depth !== 1 || $head.index(0) !== 0) return false;
	if ($head.parent.textBetween(0, $head.parentOffset).includes('\n')) return false;
	const tr = state.tr.insert(0, schema.nodes.paragraph.create());
	tr.setSelection(TextSelection.create(tr.doc, 1));
	dispatch?.(tr.scrollIntoView());
	return true;
};

/**
 * Splitting a list item, with one correction.
 *
 * `splitListItem` copies the current item's attributes onto the new one, which
 * is right for everything except `checked`: pressing Enter at the end of a
 * ticked task should start a NEW, unticked task, not a second completed one.
 */
const splitTaskAwareListItem: Command = (state, dispatch, view) => {
	const split = splitListItem(schema.nodes.list_item);
	return split(
		state,
		dispatch &&
			((tr) => {
				const { $from } = tr.selection;
				const item = $from.node(-1);
				if (item?.type === schema.nodes.list_item && item.attrs.checked === true) {
					tr.setNodeMarkup($from.before(-1), undefined, { ...item.attrs, checked: false });
				}
				dispatch(tr);
			}),
		view
	);
};

export function editorKeymap(): Plugin[] {
	const { nodes, marks } = schema;
	const hardBreak = chainCommands(exitCode, (state, dispatch) => {
		dispatch?.(state.tr.replaceSelectionWith(nodes.hard_break.create()).scrollIntoView());
		return true;
	});

	return [
		keymap({
			'Mod-z': undo,
			'Mod-y': redo,
			'Shift-Mod-z': redo,

			'Mod-b': toggleMark(marks.strong),
			'Mod-i': toggleMark(marks.em),
			'Mod-`': toggleMark(marks.code),
			'Shift-Mod-x': toggleMark(marks.strikethrough),

			Enter: chainCommands(fenceOnEnter, splitTaskAwareListItem),
			ArrowUp: escapeLeadingCodeBlock,
			Tab: sinkListItem(nodes.list_item),
			'Shift-Tab': liftListItem(nodes.list_item),

			'Shift-Enter': hardBreak,
			'Mod-Enter': hardBreak,

			// Leaving a code block from the keyboard: without this, a fenced
			// block at the end of a document is a place the caret cannot escape.
			'Shift-Mod-0': setBlockType(nodes.paragraph),

			// Undo the transformation an input rule just made, rather than
			// deleting a character — so typing `# ` and immediately regretting
			// it gives back "# " instead of an empty heading.
			Backspace: undoInputRule
		}),
		keymap(baseKeymap)
	];
}
