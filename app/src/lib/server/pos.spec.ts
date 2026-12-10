import { describe, expect, it } from 'vitest';
import { posBetween } from './pos';

describe('posBetween', () => {
	it('orders before/first/after correctly', () => {
		const first = posBetween(null, null);
		const after = posBetween(first, null);
		const before = posBetween(null, first);
		expect(before < first).toBe(true);
		expect(first < after).toBe(true);
		const mid = posBetween(before, first);
		expect(before < mid && mid < first).toBe(true);
	});

	it('stays ordered under 1000 appends and 1000 prepends', () => {
		let tail = posBetween(null, null);
		for (let i = 0; i < 1000; i++) {
			const next = posBetween(tail, null);
			expect(next > tail).toBe(true);
			tail = next;
		}
		let head = posBetween(null, null);
		for (let i = 0; i < 1000; i++) {
			const prev = posBetween(null, head);
			expect(prev < head).toBe(true);
			head = prev;
		}
	});

	it('keeps strict order under random midpoint insertion (property)', () => {
		const keys = [posBetween(null, null)];
		for (let i = 0; i < 2000; i++) {
			const j = Math.floor(Math.random() * (keys.length + 1));
			const a = j === 0 ? null : keys[j - 1];
			const b = j === keys.length ? null : keys[j];
			const k = posBetween(a, b);
			if (a !== null) expect(k > a).toBe(true);
			if (b !== null) expect(k < b).toBe(true);
			expect(k.endsWith('0')).toBe(false);
			keys.splice(j, 0, k);
		}
		expect(keys).toEqual([...keys].sort());
	});

	it('rejects out-of-order or equal bounds', () => {
		expect(() => posBetween('b', 'a')).toThrowError();
		expect(() => posBetween('a', 'a')).toThrowError();
	});
});
