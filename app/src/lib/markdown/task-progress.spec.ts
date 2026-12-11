import { describe, expect, it } from 'vitest';
import { renderMarkdown } from './render';
import { sectionProgress, type ProgressStep } from './task-progress';

const h = (level: number): ProgressStep => ({ kind: 'heading', level });
const t = (checked: boolean): ProgressStep => ({ kind: 'task', checked });

describe('sectionProgress', () => {
	it('counts a section with its subsections, and each subsection on its own', () => {
		const progress = sectionProgress([
			h(2),
			h(3),
			t(true),
			t(false),
			h(3),
			t(true),
			h(2),
			t(false)
		]);
		expect(progress).toEqual([
			{ done: 2, total: 3 },
			{ done: 1, total: 2 },
			{ done: 1, total: 1 },
			{ done: 0, total: 1 }
		]);
	});

	it('gives a heading without tasks nothing, and ignores tasks before any heading', () => {
		expect(sectionProgress([t(true), h(1), h(2), t(true), h(2)])).toEqual([
			{ done: 1, total: 1 },
			{ done: 1, total: 1 },
			null
		]);
	});

	it('closes a deeper section when a shallower heading follows', () => {
		expect(sectionProgress([h(1), h(3), t(true), h(2), t(false)])).toEqual([
			{ done: 1, total: 2 },
			{ done: 1, total: 1 },
			{ done: 0, total: 1 }
		]);
	});
});

describe('the rendered outline', () => {
	it('carries each section’s checklist progress, nested tasks included', () => {
		const { outline } = renderMarkdown(
			[
				'## Plan',
				'',
				'### One',
				'',
				'- [x] a',
				'  - [ ] nested',
				'- [ ] b',
				'',
				'### Notes',
				'',
				'Just prose.'
			].join('\n')
		);
		expect(outline.map((entry) => entry.tasks ?? null)).toEqual([
			{ done: 1, total: 3 },
			{ done: 1, total: 3 },
			null
		]);
	});
});
