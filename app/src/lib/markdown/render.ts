import type { RendererRule, Token } from 'markdown-it';
import { COPY_BUTTON_HTML } from '$lib/code-copy';
import { createMarkdownIt, isTaskChecked, isTaskItem, isTaskList } from './dialect';
import { createSlugger } from './slug';
import { sectionProgress, type ProgressStep, type TaskProgress } from './task-progress';

export type OutlineEntry = {
	id: string;
	text: string;
	level: number;
	/** Checklist progress of the heading's section; absent when it has no tasks. */
	tasks?: TaskProgress;
};
export type RenderedMarkdown = { html: string; outline: OutlineEntry[] };

/**
 * Render markdown to the design's `.prose` markup.
 *
 * The output is styled entirely by app.css §8; this module emits plain
 * elements and adds markup only where the design differs from standard HTML:
 * task lists (a checkbox is a `.box` span rather than an `<input>` so it can
 * carry the accent fill), tables (wrapped in a `.tablewrap` frame that scrolls,
 * with figure columns marked `.num`) and fenced code (wrapped in a
 * `.codeblock` with its copy button).
 *
 * Headings get slug ids because the document page's outline rail links to
 * them; the outline is collected in the same pass rather than by re-parsing.
 */
export function renderMarkdown(source: string): RenderedMarkdown {
	const md = createMarkdownIt();
	const outline: OutlineEntry[] = [];
	const slug = createSlugger();
	// Headings and tasks in document order, for the checklist progress. The
	// renderer visits tokens in order, so collecting here needs no second walk.
	const steps: ProgressStep[] = [];

	// --- task lists ---------------------------------------------------------
	const bulletListOpen: RendererRule = (tokens, idx, options, _env, self) => {
		if (isTaskList(tokens[idx])) tokens[idx].attrJoin('class', 'tasks');
		return self.renderToken(tokens, idx, options);
	};

	const listItemOpen: RendererRule = (tokens, idx, options, _env, self) => {
		const token = tokens[idx];
		if (!isTaskItem(token)) return self.renderToken(tokens, idx, options);
		const checked = isTaskChecked(token);
		steps.push({ kind: 'task', checked });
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
		const level = Number(token.tag.slice(1));
		outline.push({ id, text, level });
		steps.push({ kind: 'heading', level });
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

	// --- tables: a scrolling frame ------------------------------------------
	const tableOpen: RendererRule = (tokens, idx, options, _env, self) =>
		`<div class="tablewrap">${self.renderToken(tokens, idx, options)}`;
	// No newline left inside the frame: the editor shows these blocks under
	// `white-space: pre-wrap`, where it would draw as an empty line.
	const tableClose: RendererRule = (tokens, idx, options, _env, self) =>
		`${self.renderToken(tokens, idx, options).trimEnd()}</div>\n`;

	// --- fenced code: a copy button ------------------------------------------
	const defaultFence = md.renderer.rules.fence;
	const fence: RendererRule = (tokens, idx, options, env, self) => {
		const inner = defaultFence
			? defaultFence(tokens, idx, options, env, self)
			: self.renderToken(tokens, idx, options);
		return `<div class="codeblock">${inner.trimEnd()}${COPY_BUTTON_HTML}</div>\n`;
	};

	md.renderer.rules.table_open = tableOpen;
	md.renderer.rules.table_close = tableClose;
	md.renderer.rules.fence = fence;
	md.renderer.rules.bullet_list_open = bulletListOpen;
	md.renderer.rules.list_item_open = listItemOpen;
	md.renderer.rules.list_item_close = listItemClose;
	md.renderer.rules.heading_open = headingOpen;
	md.renderer.rules.link_open = linkOpen;

	const env = {};
	const tokens = md.parse(source ?? '', env);
	markFigureColumns(tokens);
	const html = md.renderer.render(tokens, md.options, env);
	sectionProgress(steps).forEach((tasks, index) => {
		if (tasks) outline[index].tasks = tasks;
	});
	return { html, outline };
}

/** A cell that reads as a figure: a number, optionally signed or priced. */
const FIGURE_CELL = /^[-+−~≈<>≤≥]?\s?[$€£¥]?\d/;
/** A cell that says "nothing here"; it neither makes nor breaks a column. */
const EMPTY_CELL = /^(?:|-|–|—|n\/a|\?)$/i;

/**
 * Mark the columns of every table whose body cells are all figures, so the
 * stylesheet can right-align them and keep each value on one line.
 *
 * Decided from the markdown source of each cell, which is why a cell written
 * as code (`` `h264.mp4` ``) never counts. A column the author aligned
 * themselves (`|---:|`, which markdown-it emits as an inline style on every
 * cell of it) is left alone: an explicit choice beats a guess.
 */
export function markFigureColumns(tokens: Token[]): void {
	for (let i = 0; i < tokens.length; i++) {
		if (tokens[i].type !== 'table_open') continue;
		const columns: { cells: Token[]; figures: number; others: number }[] = [];
		let col = 0;
		let j = i + 1;
		for (; j < tokens.length && tokens[j].type !== 'table_close'; j++) {
			const token = tokens[j];
			if (token.type === 'tr_open') col = 0;
			if (token.type !== 'th_open' && token.type !== 'td_open') continue;
			const column = (columns[col] ??= { cells: [], figures: 0, others: 0 });
			column.cells.push(token);
			col++;
			if (token.type !== 'td_open') continue;
			const inline = tokens[j + 1];
			const text = inline?.type === 'inline' ? inline.content.trim() : '';
			if (EMPTY_CELL.test(text)) continue;
			if (FIGURE_CELL.test(text)) column.figures++;
			else column.others++;
		}
		for (const column of columns) {
			if (!column || column.figures === 0 || column.others > 0) continue;
			if (column.cells.some((cell) => cell.attrGet('style'))) continue;
			for (const cell of column.cells) cell.attrJoin('class', 'num');
		}
		i = j;
	}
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
 * backticks, into the outline rail, where they were displayed literally, and
 * into the slug. Walking the children instead yields the text a reader sees,
 * which is also exactly what the editor's ProseMirror node reports for the same
 * heading, and that agreement is what makes the two sides' ids match.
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
