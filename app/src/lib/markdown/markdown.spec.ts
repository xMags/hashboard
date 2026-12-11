import { describe, expect, it } from 'vitest';
import { parseMarkdown } from './from-markdown';
import { renderMarkdown, markdownExcerpt } from './render';
import { schema } from './schema';
import { serializeMarkdown } from './to-markdown';

/** What the editor would store if a document were opened and saved. */
function roundTrip(source: string): string {
	return serializeMarkdown(parseMarkdown(source));
}

describe('round trip', () => {
	it('preserves every construct the schema models', () => {
		const source = [
			'# Title',
			'',
			// One line: a hard-wrapped paragraph is a soft break in markdown, so
			// the serializer reflows it. That is correct, not lossy.
			'A paragraph with **strong**, *emphasis*, `code`, ~~struck~~ and a [link](https://example.com).',
			'',
			'## Section',
			'',
			'- one',
			'- two',
			'',
			'1. first',
			'2. second',
			'',
			'> a quotation',
			'',
			'```ts',
			'const x: number = 1;',
			'```',
			'',
			'---',
			''
		].join('\n');
		expect(roundTrip(source)).toBe(source);
	});

	it('preserves task lists in both states', () => {
		const source = ['- [x] done thing', '- [ ] undone thing', ''].join('\n');
		expect(roundTrip(source)).toBe(source);
	});

	it('keeps a task list distinct from a plain bullet list', () => {
		const source = ['- plain bullet', '', '* * *', '', '- [ ] a task', ''].join('\n');
		const out = roundTrip(source);
		expect(out).toContain('- plain bullet');
		expect(out).toContain('- [ ] a task');
		// The plain bullet must not acquire a checkbox.
		expect(out).not.toContain('- [ ] plain bullet');
	});

	it('serializes edge padding paragraphs to zero bytes', () => {
		// The editor guarantees an escape paragraph around a code block at
		// either edge of the document (trailingParagraph plugin, ArrowUp
		// escape). Left empty, neither may reach `docs.content`: markdown-it
		// drops edge blank lines on parse, so keeping them would make the
		// round trip drift instead of reaching a fixed point.
		const padded = schema.nodes.doc.create(null, [
			schema.nodes.paragraph.create(),
			schema.nodes.code_block.create({ params: 'ts' }, schema.text('const a = 1;')),
			schema.nodes.paragraph.create()
		]);
		expect(serializeMarkdown(padded)).toBe('```ts\nconst a = 1;\n```\n');
	});

	it('is stable: a second pass changes nothing', () => {
		const source = ['# Doc', '', '- [ ] a', '- [x] b', '', '> quote', ''].join('\n');
		const once = roundTrip(source);
		expect(roundTrip(once)).toBe(once);
	});

	it('normalises alternative syntax to one form, idempotently', () => {
		// A WYSIWYG edits a model, so alternative spellings converge. What
		// matters is that they converge to something stable and equivalent.
		const once = roundTrip(['Setext Title', '===========', '', '* star bullet', ''].join('\n'));
		expect(once).toContain('# Setext Title');
		expect(once).toContain('- star bullet');
		expect(roundTrip(once)).toBe(once);
	});
});

describe('constructs the schema does not model', () => {
	it('round-trips a GFM table verbatim rather than dropping it', () => {
		const table = ['| a | b |', '| --- | --- |', '| 1 | 2 |'].join('\n');
		const source = `Before.\n\n${table}\n\nAfter.\n`;
		const out = roundTrip(source);
		expect(out).toContain(table);
		expect(out).toContain('Before.');
		expect(out).toContain('After.');
	});

	it('keeps a table stable across repeated saves', () => {
		const source = ['| a | b |', '| --- | --- |', '| 1 | 2 |', ''].join('\n');
		const once = roundTrip(source);
		expect(roundTrip(once)).toBe(once);
	});
});

describe('renderMarkdown', () => {
	it('escapes raw HTML instead of passing it through', () => {
		const { html } = renderMarkdown('<img src=x onerror="alert(1)"> and <b>bold</b>');
		// The property that matters is that no ELEMENT is created. The literal
		// word "onerror" surviving inside escaped text is inert, so asserting on
		// its absence would be testing the wrong thing.
		expect(html).not.toContain('<img');
		expect(html).not.toContain('<b>');
		expect(html).toContain('&lt;img');
		expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
	});

	it('escapes HTML inside a fenced code block too', () => {
		const { html } = renderMarkdown('```\n<script>alert(1)</script>\n```');
		expect(html).not.toContain('<script>');
		expect(html).toContain('&lt;script&gt;');
	});

	it('renders task lists as the design markup, not input elements', () => {
		const { html } = renderMarkdown('- [x] done\n- [ ] todo');
		expect(html).not.toContain('<input');
		expect(html).toContain('class="tasks"');
		expect(html).toContain('class="task"');
		expect(html).toContain('<span class="box box--on">');
		expect(html).toContain('<span class="box"></span>');
		expect(html).toContain('<span class="done">done</span>');
	});

	it('gives headings unique slug ids and reports them as an outline', () => {
		const { html, outline } = renderMarkdown('# The contract\n\n## Why\n\n## Why\n');
		expect(html).toContain('id="the-contract"');
		expect(outline).toEqual([
			{ id: 'the-contract', text: 'The contract', level: 1 },
			{ id: 'why', text: 'Why', level: 2 },
			{ id: 'why-2', text: 'Why', level: 2 }
		]);
	});

	it('reports a heading as it reads, not as it was written', () => {
		// The outline is displayed text, so markup must not survive into it, and
		// the id has to match what the editor computes from the same heading,
		// where the markup is a mark rather than characters. See editor/plugins.
		const { outline } = renderMarkdown(
			'## Why `git log` alone is misleading\n\n## A **bold** claim\n\n## [Home](/x) page\n'
		);
		expect(outline.map((entry) => entry.text)).toEqual([
			'Why git log alone is misleading',
			'A bold claim',
			'Home page'
		]);
		expect(outline.map((entry) => entry.id)).toEqual([
			'why-git-log-alone-is-misleading',
			'a-bold-claim',
			'home-page'
		]);
	});

	it('opens external links in a new tab with noopener, and leaves internal ones alone', () => {
		const { html } = renderMarkdown('[out](https://example.com) and [in](/cards/9f3a2b)');
		expect(html).toContain('href="https://example.com" target="_blank" rel="noopener noreferrer"');
		expect(html).toContain('href="/cards/9f3a2b"');
		expect(html).not.toContain('href="/cards/9f3a2b" target');
	});

	it('renders a GFM table inside a scrolling frame', () => {
		const { html } = renderMarkdown('| a | b |\n| --- | --- |\n| x | y |');
		expect(html).toContain('<div class="tablewrap"><table>');
		expect(html).toContain('</table></div>');
		expect(html).toContain('<th>a</th>');
	});

	it('marks a column of figures, header included, and leaves text columns alone', () => {
		const { html } = renderMarkdown(
			[
				'| File | Open | Peak |',
				'| --- | --- | --- |',
				'| `a.mp4` | 13.7 ms (1) | 160 MB |',
				'| HLS, TS | -2.5 ms | n/a |'
			].join('\n')
		);
		expect(html).toContain('<th>File</th>');
		expect(html).toContain('<th class="num">Open</th>');
		expect(html).toContain('<th class="num">Peak</th>');
		expect(html).toContain('<td class="num">13.7 ms (1)</td>');
		// "n/a" neither makes nor breaks a figure column.
		expect(html).toContain('<td class="num">n/a</td>');
		expect(html).toContain('<td><code>a.mp4</code></td>');
	});

	it('does not mark a column with any non-figure cell, or one the author aligned', () => {
		const { html } = renderMarkdown(
			['| Mixed | Aligned |', '| --- | :-: |', '| 10 | 1 |', '| Windows 10 | 2 |'].join('\n')
		);
		expect(html).not.toContain('class="num"');
	});

	it('gives a fenced code block a copy button outside the code', () => {
		const { html } = renderMarkdown('```\nnpm test\n```');
		expect(html).toMatch(
			/^<div class="codeblock"><pre><code>npm test\n<\/code><\/pre><button[^>]*class="[^"]*codecopy/
		);
	});
});

describe('markdownExcerpt', () => {
	it('strips markdown furniture and truncates', () => {
		const text = markdownExcerpt('# Heading\n\nSome **bold** body text about renditions.');
		expect(text).toBe('Some bold body text about renditions.');
	});

	it('drops fenced code rather than quoting it', () => {
		expect(markdownExcerpt('```\nconst x = 1;\n```\n\nReal prose.')).toBe('Real prose.');
	});
});
