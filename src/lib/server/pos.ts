// Fractional indexing over base-62 digit strings that sort lexicographically.
// A position strictly between any two existing keys (or before/after all of
// them) always exists, so a move/reorder writes exactly one row. Port of the
// classic midpoint algorithm (Figma/rocicorp fractional-indexing); generated
// keys never end in the smallest digit, which is what keeps every gap
// splittable.
const DIGITS = '0123456789ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz';

/** Returns a key strictly between a and b; null means unbounded on that side. */
export function posBetween(a: string | null, b: string | null): string {
	return midpoint(a ?? '', b ?? '');
}

function midpoint(a: string, b: string): string {
	if (b !== '' && a >= b) throw new Error(`posBetween: '${a}' must sort strictly before '${b}'`);
	if (a.endsWith('0') || b.endsWith('0')) throw new Error('posBetween: keys must not end in 0');
	if (b !== '') {
		// Consume the common prefix; missing digits of a count as '0'.
		let n = 0;
		while ((a.charAt(n) || '0') === b.charAt(n)) n++;
		if (n > 0) return b.slice(0, n) + midpoint(a.slice(n), b.slice(n));
	}
	const digitA = a === '' ? 0 : DIGITS.indexOf(a.charAt(0));
	const digitB = b === '' ? DIGITS.length : DIGITS.indexOf(b.charAt(0));
	if (digitB - digitA > 1) return DIGITS.charAt(Math.round(0.5 * (digitA + digitB)));
	// First digits are consecutive: no room at this position.
	if (b.length > 1) return b.slice(0, 1);
	return DIGITS.charAt(digitA) + midpoint(a.slice(1), '');
}
