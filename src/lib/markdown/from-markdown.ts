import type { MarkdownIt as Md } from 'markdown-it';
import { MarkdownParser } from 'prosemirror-markdown';
import type { Node as PMNode } from 'prosemirror-model';
import { createMarkdownIt, isTaskChecked, isTaskItem, type MarkdownPlugin } from './dialect';
import { schema } from './schema';

/**
 * Block constructs the schema does not model. Each is collapsed into a single
 * `raw_block` holding its exact source, so it survives an edit-and-save
 * untouched instead of being dropped.
 *
 * Tables are here rather than in the schema because editing them properly
 * needs prosemirror-tables — a real dependency and a real interaction surface
 * (column resize, cell selection, row commands) for something a board app's
 * documents use rarely. Read-only and lossless is the honest trade; the day
 * that stops being true, a table moves out of this list and into the schema.
 */
const UNSUPPORTED_BLOCKS = ['table'];

/**
 * Replace each unsupported block's token range with one `raw` token carrying
 * the source lines it came from.
 *
 * Editor-only: the read-only renderer keeps the real tokens, because it can
 * render a table perfectly well. Both sides therefore accept exactly the same
 * dialect — they differ only in how one construct is represented internally.
 */
const collapseUnsupported: MarkdownPlugin = (md) => {
	md.core.ruler.push('collapse_unsupported', (state) => {
		const lines = state.src.split('\n');
		for (let i = 0; i < state.tokens.length; i++) {
			const token = state.tokens[i];
			const name = token.type.replace(/_open$/, '');
			if (token.nesting !== 1 || !UNSUPPORTED_BLOCKS.includes(name)) continue;

			const end = findClose(state.tokens, i, name);
			if (end === -1 || !token.map) continue;

			const raw = new state.Token('raw', '', 0);
			raw.content = lines.slice(token.map[0], token.map[1]).join('\n');
			raw.map = token.map;
			state.tokens.splice(i, end - i + 1, raw);
		}
	});
};

function findClose(
	tokens: { type: string; nesting: number }[],
	from: number,
	name: string
): number {
	let depth = 0;
	for (let i = from; i < tokens.length; i++) {
		if (tokens[i].type === `${name}_open`) depth++;
		else if (tokens[i].type === `${name}_close`) {
			depth--;
			if (depth === 0) return i;
		}
	}
	return -1;
}

function editorTokenizer(): Md {
	return createMarkdownIt().use(collapseUnsupported);
}

export const markdownParser = new MarkdownParser(schema, editorTokenizer(), {
	blockquote: { block: 'blockquote' },
	paragraph: { block: 'paragraph' },
	// The one addition to the default mapping: a list item carries whether it
	// is a checkbox, and whether that box is ticked. See schema.ts for why this
	// is an attribute rather than its own node type.
	list_item: {
		block: 'list_item',
		getAttrs: (token) => ({ checked: isTaskItem(token) ? isTaskChecked(token) : null })
	},
	bullet_list: {
		block: 'bullet_list',
		getAttrs: (_, tokens, i) => ({ tight: listIsTight(tokens, i) })
	},
	ordered_list: {
		block: 'ordered_list',
		getAttrs: (token, tokens, i) => ({
			order: Number(token.attrGet('start')) || 1,
			tight: listIsTight(tokens, i)
		})
	},
	heading: { block: 'heading', getAttrs: (token) => ({ level: Number(token.tag.slice(1)) }) },
	code_block: { block: 'code_block', noCloseToken: true },
	fence: {
		block: 'code_block',
		getAttrs: (token) => ({ params: token.info || '' }),
		noCloseToken: true
	},
	hr: { node: 'horizontal_rule' },
	image: {
		node: 'image',
		getAttrs: (token) => ({
			src: token.attrGet('src'),
			title: token.attrGet('title') || null,
			alt: token.children?.[0]?.content || null
		})
	},
	hardbreak: { node: 'hard_break' },
	raw: { node: 'raw_block', getAttrs: (token) => ({ source: token.content }) },

	em: { mark: 'em' },
	strong: { mark: 'strong' },
	s: { mark: 'strikethrough' },
	link: {
		mark: 'link',
		getAttrs: (token) => ({ href: token.attrGet('href'), title: token.attrGet('title') || null })
	},
	code_inline: { mark: 'code', noCloseToken: true }
});

// Mirrors prosemirror-markdown's own helper: a list is "tight" when markdown-it
// hid its item paragraphs, which is how the serializer decides whether to put a
// blank line between items on the way back out.
function listIsTight(tokens: readonly { hidden: boolean; type: string }[], i: number): boolean {
	while (++i < tokens.length) {
		if (tokens[i].type !== 'list_item_open') return tokens[i].hidden;
	}
	return false;
}

/** Markdown text → editable document. */
export function parseMarkdown(source: string): PMNode {
	return markdownParser.parse(source ?? '')!;
}
