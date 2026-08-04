import MarkdownIt from 'markdown-it';
import type { MarkdownIt as Md, Token } from 'markdown-it';
import { fenceLanguage, highlightHtml } from './highlight';

/** markdown-it has no exported plugin type of its own; this is the shape. */
export type MarkdownPlugin = (md: Md) => void;

/**
 * hashboard's markdown dialect — defined once, used by three surfaces:
 *
 *   1. the read-only renderer (`render.ts`), for card descriptions and the
 *      document reading state,
 *   2. the editor's parser (`from-markdown.ts`), which builds the ProseMirror
 *      document typing acts on,
 *   3. nothing else. If a fourth surface appears it uses this too.
 *
 * The three MUST agree. If the reader accepted a construct the editor did not,
 * opening a document would silently drop it on the next save — and `docs`
 * content is what the `.md` rendition serves to agents, so a drop is not a
 * cosmetic bug.
 *
 * `html: false` is the load-bearing option: raw HTML in a document is escaped
 * rather than passed through. Documents are written by authenticated principals
 * and by agents, and are read by everyone who can see the card — so unescaped
 * HTML would be a stored-XSS vector reachable by anyone who can write a
 * comment-shaped string. Escaping at the parser means there is no sanitiser to
 * keep correct, and no sanitiser dependency to keep patched.
 */
export function createMarkdownIt(): Md {
	// The default preset, which is CommonMark plus GFM tables and
	// strikethrough. `typographer` stays off: it rewrites quotes and dashes,
	// and this markdown is round-tripped back into storage — a renderer that
	// edits the author's punctuation would make every save a diff.
	return MarkdownIt({
		html: false, // see above — not negotiable
		linkify: true,
		breaks: false,
		typographer: false,
		// Fenced code gets hljs classes; '' falls back to markdown-it's own
		// escaping. Only the renderer reads this — the editor's parser carries
		// code as plain text and highlights it with decorations instead
		// (editor/highlight.ts), from the same lowlight parse.
		highlight: (code, lang) => highlightHtml(code, fenceLanguage(lang)) ?? ''
	}).use(taskLists);
}

const TASK_PREFIX = /^\[([ xX])\]\s+/;

/**
 * GFM task lists.
 *
 * markdown-it does not model these, and the two published plugins render a
 * real `<input type="checkbox">`, which cannot be styled into the design's
 * `.box` / `.box--on` mark. This is ~30 lines and stays ours.
 *
 * The rule only annotates tokens; how a checkbox is drawn is left to the
 * renderer, so the editor and the read-only view can differ (one is clickable,
 * the other inert) without the parse differing.
 */
export const taskLists: MarkdownPlugin = (md) => {
	md.core.ruler.after('inline', 'task_lists', (state) => {
		const tokens = state.tokens;
		for (let i = 0; i < tokens.length; i++) {
			if (tokens[i].type !== 'list_item_open') continue;

			// The item's text is the first inline token before its close.
			const inline = firstInline(tokens, i);
			if (!inline) continue;
			const match = TASK_PREFIX.exec(inline.content);
			if (!match) continue;

			const checked = match[1] !== ' ';
			tokens[i].meta = { ...tokens[i].meta, task: true, checked };
			// The CLOSE token needs the mark too: a renderer rule sees one token
			// at a time, so `list_item_close` has no other way to know it is
			// closing a task item and must emit the text wrapper's `</span>`.
			const close = matchingClose(tokens, i);
			if (close) close.meta = { ...close.meta, task: true, checked };

			// Strip the marker from both the token and its first text child;
			// markdown-it keeps them in sync and the renderer reads the child.
			inline.content = inline.content.slice(match[0].length);
			const firstText = inline.children?.find((c) => c.type === 'text');
			if (firstText) firstText.content = firstText.content.replace(TASK_PREFIX, '');

			// Mark the enclosing list so it can drop its bullets.
			const list = enclosingList(tokens, i);
			if (list) list.meta = { ...list.meta, tasks: true };
		}
	});
};

/** The `list_item_close` that pairs with the open token at `itemOpenIndex`. */
function matchingClose(tokens: Token[], itemOpenIndex: number): Token | null {
	let depth = 0;
	for (let i = itemOpenIndex; i < tokens.length; i++) {
		if (tokens[i].type === 'list_item_open') depth++;
		else if (tokens[i].type === 'list_item_close') {
			depth--;
			if (depth === 0) return tokens[i];
		}
	}
	return null;
}

function firstInline(tokens: Token[], itemOpenIndex: number): Token | null {
	for (let i = itemOpenIndex + 1; i < tokens.length; i++) {
		if (tokens[i].type === 'inline') return tokens[i];
		if (tokens[i].type === 'list_item_close') return null;
	}
	return null;
}

/** Walk back to the list_open this item belongs to, skipping nested lists. */
function enclosingList(tokens: Token[], itemOpenIndex: number): Token | null {
	let depth = 0;
	for (let i = itemOpenIndex - 1; i >= 0; i--) {
		const type = tokens[i].type;
		if (type === 'bullet_list_close' || type === 'ordered_list_close') depth++;
		else if (type === 'bullet_list_open' || type === 'ordered_list_open') {
			if (depth === 0) return tokens[i];
			depth--;
		}
	}
	return null;
}

export function isTaskItem(token: Token): boolean {
	return token.meta?.task === true;
}

export function isTaskChecked(token: Token): boolean {
	return token.meta?.checked === true;
}

export function isTaskList(token: Token): boolean {
	return token.meta?.tasks === true;
}
