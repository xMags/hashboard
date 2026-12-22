import { describe, expect, it } from 'vitest';
import { documentProgress, nextStep } from './document-progress';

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

describe('nextStep', () => {
	it('uses the step the document states', () => {
		const source =
			'**5 of 14 items done.** Next: S2.1 Report playing. Not deployed.\n\n- [ ] Other';
		expect(nextStep(source)).toBe('S2.1 Report playing');
	});

	it('falls back to the first open item, by name only', () => {
		const source = '- [x] **M1.1** Open a file\n- [ ] **M1.2** Playlist `panel`: a list of files';
		expect(nextStep(source)).toBe('M1.2 Playlist panel');
	});

	it('drops a leading item number and follows link text', () => {
		expect(nextStep('- [ ] 9. Publish [the image](/docs/1) (later)')).toBe('Publish the image');
	});

	it('ignores tick boxes inside code and says nothing without a step', () => {
		expect(nextStep('```\n- [ ] sample\n```\n')).toBeNull();
		expect(nextStep('- [x] All done')).toBeNull();
	});
});
