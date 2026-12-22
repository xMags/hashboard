import { describe, expect, it } from 'vitest';
import { highlightParts, searchWords } from './search-words';

const marked = (text: string, query: string) =>
	highlightParts(text, query)
		.map((part) => (part.isMatch ? `[${part.text}]` : part.text))
		.join('');

describe('searchWords', () => {
	it('splits on any space and drops repeats', () => {
		expect(searchWords('  garden   plan garden ')).toEqual(['garden', 'plan']);
	});
});

describe('highlightParts', () => {
	it('marks every word, whatever its case or order', () => {
		expect(marked('Garden: watering Plan', 'plan garden')).toBe('[Garden]: watering [Plan]');
	});

	it('prefers the longer word where two overlap', () => {
		expect(marked('checklist', 'check checklist')).toBe('[checklist]');
	});

	it('reads symbols as themselves', () => {
		expect(marked('C++ (draft)', 'c++ (draft)')).toBe('[C++] [(draft)]');
	});
});
