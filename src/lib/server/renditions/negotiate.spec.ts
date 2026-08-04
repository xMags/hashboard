import { describe, expect, it } from 'vitest';
import { matchResource, wantedRendition } from './negotiate';

describe('wantedRendition', () => {
	it('forces markdown for a .md suffix regardless of Accept', () => {
		const r = wantedRendition('/cards/abc.md', 'text/html,application/xhtml+xml');
		expect(r).toEqual({ target: '/cards/abc', kind: 'markdown', forced: true });
	});

	it('selects markdown for an explicit Accept', () => {
		const r = wantedRendition('/cards/abc', 'text/markdown');
		expect(r.kind).toBe('markdown');
		expect(r.forced).toBe(false);
	});

	it('selects json for Accept: application/json without text/html', () => {
		expect(wantedRendition('/boards/x', 'application/json').kind).toBe('json');
		// browsers send both — html wins
		expect(wantedRendition('/boards/x', 'text/html,application/json').kind).toBeNull();
	});

	it('falls through to html for plain browser requests', () => {
		expect(wantedRendition('/cards/abc', 'text/html,*/*').kind).toBeNull();
		expect(wantedRendition('/cards/abc', null).kind).toBeNull();
	});
});

describe('matchResource', () => {
	it('matches the three resource URL shapes and nothing else', () => {
		expect(matchResource('/boards/b1')).toEqual({ type: 'board', id: 'b1' });
		expect(matchResource('/cards/c1')).toEqual({ type: 'card', id: 'c1' });
		expect(matchResource('/docs/d1')).toEqual({ type: 'doc', id: 'd1' });
		expect(matchResource('/inbox')).toBeNull();
		expect(matchResource('/cards/c1/comments')).toBeNull();
		expect(matchResource('/api/v1/cards/c1')).toBeNull();
	});
});
