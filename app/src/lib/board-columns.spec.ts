import { describe, expect, it } from 'vitest';
import {
	columnStage,
	insertionIndex,
	isDoneColumn,
	latestFirst,
	splitCardTitle,
	storedNeighbours
} from './board-columns';

describe('columnStage', () => {
	it('knows the usual names and admits when it does not', () => {
		expect(columnStage('To do')).toBe('todo');
		expect(columnStage('In progress')).toBe('doing');
		expect(columnStage('Shipped')).toBe('done');
		expect(columnStage('Servers, loaded when needed')).toBeNull();
	});
});

describe('isDoneColumn', () => {
	it('goes by the whole name, whatever its case', () => {
		expect(isDoneColumn('Done')).toBe(true);
		expect(isDoneColumn(' completed ')).toBe(true);
		expect(isDoneColumn('Not done yet')).toBe(false);
		expect(isDoneColumn('Doing')).toBe(false);
	});
});

describe('latestFirst', () => {
	it('shows the newest cards on top and leaves the stored order alone', () => {
		const stored = ['a', 'b', 'c'];
		expect(latestFirst(stored, 2)).toEqual(['c', 'b']);
		expect(latestFirst(stored, Infinity)).toEqual(['c', 'b', 'a']);
		expect(stored).toEqual(['a', 'b', 'c']);
	});
});

describe('splitCardTitle', () => {
	it('sets a step number apart from the name', () => {
		expect(splitCardTitle('M18.5 Fewer false alarms')).toEqual({
			number: 'M18.5',
			name: 'Fewer false alarms'
		});
		expect(splitCardTitle('M2.10: Playlist').number).toBe('M2.10');
	});

	it('leaves names that merely contain digits whole', () => {
		for (const title of [
			'AV1 decoder',
			'UTF-8 names',
			'MPEG-4 motion',
			'5.1 sound',
			'M18.5',
			'Milestone 3: styled'
		]) {
			expect(splitCardTitle(title)).toEqual({ number: null, name: title });
		}
	});
});

describe('a drop in a newest-first column', () => {
	// Stored oldest first; on screen this reads d, c and then "Show all".
	const stored = ['a', 'b', 'c', 'd'];
	const place = (prevId: string | null, nextId: string | null) => {
		const neighbours = storedNeighbours({ prevId, nextId }, stored);
		return { ...neighbours, index: insertionIndex(neighbours, stored) };
	};

	it('at the top becomes the newest card', () => {
		expect(place(null, 'd')).toEqual({ prevId: 'd', nextId: null, index: 4 });
	});

	it('between two cards lands between the same two', () => {
		expect(place('d', 'c')).toEqual({ prevId: 'c', nextId: 'd', index: 3 });
	});

	it('at the bottom stays in front of the older cards out of sight', () => {
		expect(place('c', null)).toEqual({ prevId: 'b', nextId: 'c', index: 2 });
	});

	it('at the very bottom of a fully shown column becomes the oldest', () => {
		expect(place('a', null)).toEqual({ prevId: null, nextId: 'a', index: 0 });
	});

	it('in an empty column has no neighbours', () => {
		const neighbours = storedNeighbours({ prevId: null, nextId: null }, []);
		expect(neighbours).toEqual({ prevId: null, nextId: null });
		expect(insertionIndex(neighbours, [])).toBe(0);
	});
});
