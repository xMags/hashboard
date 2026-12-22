import { describe, expect, it } from 'vitest';
import { documentProgress } from './document-progress';

describe('documentProgress', () => {
	it('counts every tick box, nested ones included', () => {
		const source = '# Plan\n\n- [x] one\n  - [ ] nested\n- [X] two\n\n## Later\n\n- [ ] three\n';
		expect(documentProgress(source)).toEqual({ done: 2, total: 4 });
	});

	it('is null without a checklist, so prose never claims "0 of 0"', () => {
		expect(documentProgress('Just prose about `[ ]` boxes.')).toBeNull();
		expect(documentProgress('')).toBeNull();
	});

	it('ignores tick boxes quoted in a code block', () => {
		expect(documentProgress('```md\n- [x] example\n```\n')).toBeNull();
	});

	it('believes a stated total over the boxes left after folding', () => {
		const source = '# Checklist\n\n**261 of 309 items done.** Next: M19.2.\n\n- [x] a\n- [ ] b\n';
		expect(documentProgress(source)).toEqual({ done: 261, total: 309 });
	});

	it('falls back to counting when the stated total cannot be right', () => {
		expect(documentProgress('**9 of 3 items done.**\n\n- [x] a\n')).toEqual({ done: 1, total: 1 });
	});
});
