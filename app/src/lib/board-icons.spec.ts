import { describe, expect, it } from 'vitest';
import { boardColor, boardIconBody, boardLetter } from './board-icons';
import { boardHue } from './labels';

describe('boardLetter', () => {
	it.each([
		['hashboard', 'H'],
		['  "Quoted" name', 'Q'],
		['3D viewer', '3'],
		['émile', 'É'],
		['🚀', '#']
	])('%s shows %s', (name, letter) => {
		expect(boardLetter(name)).toBe(letter);
	});
});

describe('boardColor', () => {
	it('prefers the chosen colour and falls back to the one derived from the id', () => {
		expect(boardColor({ id: 'a', color: 'lime' })).toBe('lime');
		expect(boardColor({ id: 'a', color: null })).toBe(boardHue('a'));
	});
});

describe('boardIconBody', () => {
	it('returns markup for known names only', () => {
		expect(boardIconBody('server')).toContain('<rect');
		expect(boardIconBody(null)).toBeNull();
		expect(boardIconBody('no-such-icon')).toBeNull();
		expect(boardIconBody('constructor')).toBeNull();
	});
});
