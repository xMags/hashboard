import type { Element, Root, RootContent } from 'hast';
import { common, createLowlight } from 'lowlight';

/**
 * Syntax highlighting for fenced code, shared by the two surfaces that show
 * code: the read-only renderer (`render.ts`, via markdown-it's `highlight`
 * option) and the editor (`editor/highlight.ts`, as inline decorations).
 *
 * Both consume the SAME lowlight parse — one as serialized HTML, one as
 * class-carrying offset spans — so a block is guaranteed to look identical
 * whether it is being read or edited.
 *
 * lowlight is highlight.js emitting hast trees instead of HTML strings. The
 * tree form is why it was chosen over highlight.js directly: decorations need
 * text offsets, and offsets fall out of a tree walk but not out of an HTML
 * string. `common` registers ~37 languages plus their aliases.
 */
const lowlight = createLowlight(common);

/**
 * The language of a fence, or null when it cannot be highlighted.
 *
 * `info` is the raw fence info string (` ```ts title=x ` → `ts title=x`); only
 * the first word names the language. Gating on `registered()` matters twice
 * over: unknown languages skip highlighting instead of throwing, and — since
 * the info string is author input — only OUR registered names can ever reach
 * lowlight or come back as class names.
 */
export function fenceLanguage(info: string | null | undefined): string | null {
	const lang = (info ?? '').trim().split(/\s+/)[0]?.toLowerCase() ?? '';
	return lang !== '' && lowlight.registered(lang) ? lang : null;
}

/** One highlighted run: [from, to) in code-text offsets, hljs-* class names. */
export type HighlightSpan = { from: number; to: number; className: string };

/**
 * Highlight to offset spans, for the editor's decorations.
 *
 * hljs nests scopes (a string inside a template literal inside a function), so
 * a text node's classes are the union of every element above it. Only runs
 * that carry at least one class are emitted — undecorated text needs no span.
 */
export function highlightSpans(code: string, lang: string): HighlightSpan[] {
	const spans: HighlightSpan[] = [];
	let offset = 0;

	const walk = (node: Root | RootContent, classes: string[]): void => {
		if (node.type === 'text') {
			if (classes.length > 0) {
				spans.push({ from: offset, to: offset + node.value.length, className: classes.join(' ') });
			}
			offset += node.value.length;
			return;
		}
		if (node.type !== 'root' && node.type !== 'element') return;
		const own = node.type === 'element' ? classNamesOf(node) : [];
		for (const child of node.children) walk(child, own.length ? [...classes, ...own] : classes);
	};

	walk(lowlight.highlight(lang, code), []);
	return spans;
}

/**
 * Highlight to HTML, for markdown-it's `highlight` option.
 *
 * Returns null for a null language so the caller can fall back to markdown-it's
 * own escaping (returning '' does exactly that on the markdown-it side).
 *
 * SECURITY: the escaping below is load-bearing. markdown-it trusts whatever a
 * `highlight` callback returns and emits it verbatim inside `<pre><code>`, so
 * this function inherits the `html: false` XSS contract from dialect.ts. Text
 * must be escaped HERE; class names are safe because they come from hljs
 * grammars, never from the document. Asserted in markdown.spec.ts.
 */
export function highlightHtml(code: string, lang: string | null): string | null {
	if (lang === null) return null;
	return toHtml(lowlight.highlight(lang, code));
}

function toHtml(node: Root | RootContent): string {
	if (node.type === 'text') return escapeHtml(node.value);
	if (node.type !== 'root' && node.type !== 'element') return '';
	const inner = node.children.map(toHtml).join('');
	if (node.type === 'root') return inner;
	// hljs emits only <span class="…"> elements — nothing else to serialize.
	return `<span class="${classNamesOf(node).join(' ')}">${inner}</span>`;
}

function classNamesOf(node: Element): string[] {
	const value = node.properties?.className;
	return Array.isArray(value) ? value.map(String) : [];
}

function escapeHtml(text: string): string {
	return text
		.replace(/&/g, '&amp;')
		.replace(/</g, '&lt;')
		.replace(/>/g, '&gt;')
		.replace(/"/g, '&quot;');
}
