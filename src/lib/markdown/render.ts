import type { RendererRule, Token } from 'markdown-it';
import { createMarkdownIt, isTaskChecked, isTaskItem, isTaskList } from './dialect';
import { createSlugger } from './slug';

export type OutlineEntry = { id: string; text: string; level: number };
export type RenderedMarkdown = { html: string; outline: OutlineEntry[] };

/**
 * Render markdown to the design's `.prose` markup.
 *
 * The output is styled entirely by app.css §8 — this module emits plain
 * elements and adds a class only where the design's markup differs from
 * standard HTML, which is exactly one place: task lists, where a checkbox is
 * a `.box` span rather than an `<input>` so it can carry the accent fill.
 *
 * Headings get slug ids because the document page's outline rail links to
 * them; the outline is collected in the same pass rather than by re-parsing.
 */
export function renderMarkdown(source: string): RenderedMarkdown {
	const md = createMarkdownIt();
	const outline: OutlineEntry[] = [];
	const slug = createSlugger();

	// --- task lists ---------------------------------------------------------
	const bulletListOpen: RendererRule = (tokens, idx, options, _env, self) => {
		if (isTaskList(tokens[idx])) tokens[idx].attrJoin('class', 'tasks');
		return self.renderToken(tokens, idx, options);
	};

	const listItemOpen: RendererRule = (tokens, idx, options, _env, self) => {
		const token = tokens[idx];
		if (!isTaskItem(token)) return self.renderToken(tokens, idx, options);
		const checked = isTaskChecked(token);
		token.attrJoin('class', 'task');
		const box = checked
			? '<span class="box box--on"><svg><use href="#i-check"/></svg></span>'
			: '<span class="box"></span>';
		// The text is wrapped so `.done` can strike it without also striking
		// the checkbox sitting beside it in the same flex row.
		return `${self.renderToken(tokens, idx, options)}${box}<span${checked ? ' class="done"' : ''}>`;
	};

	const listItemClose: RendererRule = (tokens, idx, options, _env, self) => {
		const closing = isTaskItem(tokens[idx]) ? '</span>' : '';
		return closing + self.renderToken(tokens, idx, options);
	};

	// --- headings: slug ids + outline ---------------------------------------
	const headingOpen: RendererRule = (tokens, idx, options, _env, self) => {
		const token = tokens[idx];
		const text = headingText(tokens[idx + 1]);
		const id = slug(text);
		token.attrSet('id', id);
		outline.push({ id, text, level: Number(token.tag.slice(1)) });
		return self.renderToken(tokens, idx, options);
	};

	// --- links: outbound links leave the app, inbound ones do not -----------
	const linkOpen: RendererRule = (tokens, idx, options, _env, self) => {
		// markdown-it types an attribute as string | number, so coerce before
		// pattern-matching rather than assuming.
		const href = String(tokens[idx].attrGet('href') ?? '');
		if (/^https?:\/\//i.test(href)) {
			tokens[idx].attrSet('target', '_blank');
			// noopener is the security half (denies window.opener access);
			// noreferrer keeps a private instance's URLs out of referer logs.
			tokens[idx].attrSet('rel', 'noopener noreferrer');
		}
		return self.renderToken(tokens, idx, options);
	};

	md.renderer.rules.bullet_list_open = bulletListOpen;
	md.renderer.rules.list_item_open = listItemOpen;
	md.renderer.rules.list_item_close = listItemClose;
	md.renderer.rules.heading_open = headingOpen;
	md.renderer.rules.link_open = linkOpen;

	const html = md.render(source ?? '');
	return { html, outline };
}

/** Collect the outline without paying for HTML rendering. */
export function markdownOutline(source: string): OutlineEntry[] {
	return renderMarkdown(source).outline;
}

/** First paragraph-ish line, for list rows and search results. */
export function markdownExcerpt(source: string, max = 160): string {
	const text = (source ?? '')
		.replace(/^---\n[\s\S]*?\n---\n/, '') // frontmatter, if any leaked in
		.replace(/^#{1,6}\s+.*$/gm, '') // headings
		.replace(/```[\s\S]*?```/g, '') // fenced code
		.replace(/[*_`>#|-]/g, '')
		.replace(/\s+/g, ' ')
		.trim();
	return text.length > max ? `${text.slice(0, max).trimEnd()}…` : text;
}

/**
 * A heading as READ, not as written.
 *
 * An inline token's own `.content` is the raw markdown source, so a heading
 * written ``## Why `git log` alone is misleading`` came through carrying its
 * backticks — into the outline rail, where they were displayed literally, and
 * into the slug. Walking the children instead yields the text a reader sees,
 * which is also exactly what the editor's ProseMirror node reports for the same
 * heading — and that agreement is what makes the two sides' ids match.
 */
function headingText(inline: Token | undefined): string {
	if (!inline?.children) return inline?.content ?? '';
	return inline.children
		.map((child) => {
			// `text` is prose, `code_inline` is a span of code with its delimiters
			// already stripped; every other child is either a mark boundary
			// (carrying no text of its own) or a construct with no reading, and a
			// setext heading's line break reads as a space.
			if (child.type === 'text' || child.type === 'code_inline') return child.content;
			return child.type === 'softbreak' || child.type === 'hardbreak' ? ' ' : '';
		})
		.join('');
}
