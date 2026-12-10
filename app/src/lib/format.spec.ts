import { describe, expect, it } from 'vitest';
import { dueLabel, longDate, timeAgo } from './format';

// Local-time constructors throughout: these helpers compare calendar days in
// the viewer's own time zone, so the fixtures must be built the same way.
const now = new Date(2026, 11, 11, 15, 0, 0);

describe('dueLabel', () => {
	it('names the days around today', () => {
		expect(dueLabel(new Date(2026, 11, 11, 9), now)).toBe('Today');
		expect(dueLabel(new Date(2026, 11, 12, 9), now)).toBe('Tomorrow');
		expect(dueLabel(new Date(2026, 11, 10, 9), now)).toBe('Yesterday');
	});
	it('drops the year only within the current one', () => {
		expect(dueLabel(new Date(2026, 11, 18), now)).toBe('Dec 18');
		expect(dueLabel(new Date(2027, 0, 3), now)).toBe('Jan 3, 2027');
	});
});

describe('longDate', () => {
	it('always carries the year', () => {
		expect(longDate(new Date(2026, 11, 4))).toBe('Dec 4, 2026');
	});
});

describe('timeAgo', () => {
	it('counts minutes and hours with correct plurals', () => {
		expect(timeAgo(new Date(now.getTime() - 20_000), now)).toBe('just now');
		expect(timeAgo(new Date(now.getTime() - 60_000), now)).toBe('1 minute ago');
		expect(timeAgo(new Date(now.getTime() - 22 * 60_000), now)).toBe('22 minutes ago');
		expect(timeAgo(new Date(2026, 11, 11, 14, 0), now)).toBe('1 hour ago');
		expect(timeAgo(new Date(2026, 11, 11, 1, 0), now)).toBe('14 hours ago');
	});
	it('switches to days once the date changes', () => {
		expect(timeAgo(new Date(2026, 11, 10, 23, 0), now)).toBe('yesterday');
		expect(timeAgo(new Date(2026, 7, 2), now)).toBe('on Aug 2');
		expect(timeAgo(new Date(2025, 7, 2), now)).toBe('on Aug 2, 2025');
	});
});
