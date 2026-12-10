import { describe, expect, it } from 'vitest';
import { fenceLanguage, highlightHtml, highlightSpans } from './highlight';
import { renderMarkdown } from './render';

describe('fenceLanguage', () => {
	it('takes the first word of the info string, case-insensitively', () => {
		expect(fenceLanguage('ts')).toBe('ts');
		expect(fenceLanguage('TS title=x')).toBe('ts');
	});

	it('refuses languages lowlight does not register', () => {
		// The info string is author input; an unknown name must mean "no
		// highlighting", never an exception or a fabricated class name.
		expect(fenceLanguage('definitely-not-a-language')).toBeNull();
		expect(fenceLanguage('')).toBeNull();
		expect(fenceLanguage(null)).toBeNull();
	});
});

describe('highlightHtml', () => {
	it('emits hljs-classed spans', () => {
		const html = highlightHtml('const x = 1;', 'js');
		expect(html).toContain('hljs-keyword');
		expect(html).toContain('const');
	});

	/**
	 * The load-bearing case. markdown-it emits a highlight callback's return
	 * value VERBATIM, so this function inherits the `html: false` XSS contract:
	 * markup inside a code block must come out as text, exactly as it does on
	 * the unhighlighted path.
	 */
	it('escapes markup inside highlighted code', () => {
		const html = highlightHtml('const a = "<img src=x onerror=alert(1)>";', 'js');
		expect(html).not.toContain('<img');
		expect(html).toContain('&lt;img');
	});

	it('escapes markup end to end through renderMarkdown', () => {
		const source = ['```html', '<script>alert(1)</script>', '```', ''].join('\n');
		const { html } = renderMarkdown(source);
		expect(html).not.toContain('<script>');
		// Highlighted (the html grammar tags the element name)…
		expect(html).toContain('hljs-');
		// …and still text, not markup.
		expect(html).toContain('&lt;');
	});

	it('falls back to plain escaped code for unknown languages', () => {
		const source = ['```nope', '<b>bold?</b>', '```', ''].join('\n');
		const { html } = renderMarkdown(source);
		expect(html).not.toContain('<b>');
		expect(html).toContain('&lt;b&gt;');
	});
});

describe('highlightSpans', () => {
	it('reports offsets that index the original code text', () => {
		const code = 'const x = 1;';
		const spans = highlightSpans(code, 'js');
		const keyword = spans.find((s) => s.className.includes('hljs-keyword'));
		expect(keyword).toBeDefined();
		expect(code.slice(keyword!.from, keyword!.to)).toBe('const');
	});

	it('covers only classed runs, within bounds', () => {
		const code = 'let n = 42; // answer\n';
		for (const span of highlightSpans(code, 'js')) {
			expect(span.from).toBeGreaterThanOrEqual(0);
			expect(span.to).toBeGreaterThan(span.from);
			expect(span.to).toBeLessThanOrEqual(code.length);
			expect(span.className).toMatch(/hljs-/);
		}
	});
});
