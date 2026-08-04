/**
 * The label palette.
 *
 * `labels.color` is user DATA, not a theme decision, which is why the eight
 * hues live as literal values in app.css §9 rather than as tokens. Two rules
 * from the design keep them subordinate, and both are enforced here:
 *
 *   1. The label NAME is always `--ink-2`; the hue is a dot beside it, never a
 *      fill and never the text colour. That is CSS's job (`.label i`).
 *   2. MAGENTA IS NOT IN THE PALETTE. A user-creatable magenta label would
 *      make `--alert` — "something is broken or gone" — mean nothing within a
 *      week. This module is the gate: the labels UI offers exactly this list.
 */
export const LABEL_COLORS = [
	'amber',
	'green',
	'blue',
	'indigo',
	'orange',
	'red',
	'lime',
	'slate'
] as const;

export type LabelColor = (typeof LABEL_COLORS)[number];

const KNOWN = new Set<string>(LABEL_COLORS);

export const DEFAULT_LABEL_COLOR: LabelColor = 'slate';

export function isLabelColor(value: string): value is LabelColor {
	return KNOWN.has(value);
}

/**
 * Map a stored colour onto its CSS class.
 *
 * The column is free text and the REST API accepts any string, so a label
 * created through the API can hold something outside the palette. Rather than
 * refusing to render it, an unrecognised value falls back to slate — a label
 * whose hue is wrong is a cosmetic problem; a label that fails to render is a
 * card whose metadata silently disappeared.
 */
export function labelClass(color: string | null | undefined): string {
	return `l-${color && isLabelColor(color) ? color : DEFAULT_LABEL_COLOR}`;
}

/**
 * The rail's board dot.
 *
 * `boards` has no colour column, and adding one would be a migration for pure
 * decoration — the dot exists so a board is findable in a list by shape, not
 * to carry meaning. Deriving it from the id gives every board a stable,
 * distinct-enough hue for free, and it never has to be chosen, stored or
 * migrated. Same palette as labels, so nothing new enters the design.
 */
export function boardHue(id: string): LabelColor {
	// FNV-1a. Any stable hash works; this one is four lines and has no
	// clustering on the short similar strings a UUID prefix produces.
	let hash = 0x811c9dc5;
	for (let i = 0; i < id.length; i++) {
		hash ^= id.charCodeAt(i);
		hash = Math.imul(hash, 0x01000193) >>> 0;
	}
	return LABEL_COLORS[hash % LABEL_COLORS.length];
}
