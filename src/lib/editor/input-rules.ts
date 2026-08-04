import {
	inputRules,
	textblockTypeInputRule,
	wrappingInputRule,
	InputRule
} from 'prosemirror-inputrules';
import type { MarkType, NodeType } from 'prosemirror-model';
import type { Plugin } from 'prosemirror-state';
import { schema } from '$lib/markdown/schema';

/**
 * Markdown is the input language.
 *
 * Every construct below transforms the moment you finish typing its marker, so
 * markdown syntax never survives as literal text in the document. This is the
 * whole reason the editor can be a WYSIWYG without being a second, competing
 * way to write: you type markdown, you get the document.
 *
 * Marks are handled by `markRule`, which prosemirror-inputrules has no
 * equivalent for — its helpers only build block nodes.
 */

/**
 * `**bold**` → bold. On match the marker characters are deleted and the
 * captured text takes the mark.
 *
 * The mark is then removed from the stored set, so the next character typed is
 * unmarked. Without that, finishing `**bold**` would leave you typing in bold
 * forever, which is exactly the behaviour markdown users are escaping.
 */
function markRule(pattern: RegExp, markType: MarkType): InputRule {
	return new InputRule(pattern, (state, match, start, end) => {
		const captured = match[1];
		if (!captured) return null;

		const tr = state.tr;
		// Delete the trailing marker first so the earlier offsets stay valid.
		const textStart = start + match[0].indexOf(captured);
		const textEnd = textStart + captured.length;
		if (textEnd < end) tr.delete(textEnd, end);
		if (textStart > start) tr.delete(start, textStart);

		tr.addMark(start, start + captured.length, markType.create());
		tr.removeStoredMark(markType);
		return tr;
	});
}

/** `[text](href)` → a link, in one keystroke, without a dialog. */
function linkRule(markType: MarkType): InputRule {
	return new InputRule(/\[([^\]]+)]\(([^)\s]+)(?:\s+"([^"]*)")?\)$/, (state, match, start, end) => {
		const [, text, href, title] = match;
		const tr = state.tr.replaceWith(start, end, schema.text(text));
		tr.addMark(start, start + text.length, markType.create({ href, title: title ?? null }));
		tr.removeStoredMark(markType);
		return tr;
	});
}

/**
 * `[ ] ` or `[x] ` typed at the start of an existing list item turns it into a
 * checkbox.
 *
 * Deliberately a separate rule from the bullet rule rather than one combined
 * `- [ ] ` pattern, because that is the order the characters actually arrive:
 * typing `- ` has already produced a list item by the time `[` is pressed, so
 * a combined pattern would never match.
 */
function taskRule(): InputRule {
	return new InputRule(/^\[([ xX])]\s$/, (state, match, start, end) => {
		const $start = state.doc.resolve(start);
		// The paragraph's parent must be a list item, and this must be its
		// first paragraph — otherwise `[x] ` mid-document would tick something.
		const item = $start.node(-1);
		if (item?.type !== schema.nodes.list_item || $start.index(-1) !== 0) return null;

		const tr = state.tr.delete(start, end);
		tr.setNodeMarkup($start.before(-1), undefined, {
			...item.attrs,
			checked: match[1] !== ' '
		});
		return tr;
	});
}

export function markdownInputRules(): Plugin {
	const { nodes, marks } = schema;
	return inputRules({
		rules: [
			// --- blocks ------------------------------------------------------
			// `> ` quote
			wrappingInputRule(/^\s*>\s$/, nodes.blockquote),
			// `1. ` ordered list, joining a run of them into one list
			wrappingInputRule(
				/^(\d+)\.\s$/,
				nodes.ordered_list,
				(match) => ({ order: Number(match[1]) }),
				(match, node) => node.childCount + (node.attrs.order as number) === Number(match[1])
			),
			// `- `, `* ` or `+ ` bullet list
			wrappingInputRule(/^\s*([-+*])\s$/, nodes.bullet_list),
			// `[ ] ` inside a bullet — see taskRule
			taskRule(),
			// ```` ```ts ```` fenced code, capturing the language
			textblockTypeInputRule(/^```([a-zA-Z0-9+#._-]*)[\s\n]$/, nodes.code_block, (match) => ({
				params: match[1] ?? ''
			})),
			// `# ` … `###### ` headings
			textblockTypeInputRule(/^(#{1,6})\s$/, nodes.heading, (match) => ({
				level: match[1].length
			})),
			// `---` on its own line
			new InputRule(/^(?:---|___|\*\*\*)$/, (state, _match, start, end) =>
				state.tr.replaceWith(start, end, nodes.horizontal_rule.create()).scrollIntoView()
			),

			// --- marks -------------------------------------------------------
			// Order matters: `**` must be tried before `*`, or bold would be
			// consumed as an emphasis of a string starting with `*`.
			markRule(/(?:\*\*)([^*]+)(?:\*\*)$/, marks.strong),
			markRule(/(?:__)([^_]+)(?:__)$/, marks.strong),
			markRule(/(?:^|[^*])\*([^*]+)\*$/, marks.em),
			markRule(/(?:^|[^_])_([^_]+)_$/, marks.em),
			markRule(/(?:~~)([^~]+)(?:~~)$/, marks.strikethrough),
			markRule(/(?:`)([^`]+)(?:`)$/, marks.code),
			linkRule(marks.link)
		]
	});
}

/** Exported for the keymap: Backspace undoes the input rule you just triggered. */
export { undoInputRule } from 'prosemirror-inputrules';

export type { NodeType };
