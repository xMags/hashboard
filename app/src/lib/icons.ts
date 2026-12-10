/**
 * The icon set, as one record so names and markup cannot drift apart.
 *
 * Every mockup carried its own copy of this sprite inline; here it is defined
 * once, rendered once per document by `IconSprite.svelte`, and referenced by
 * `<use href="#i-name">` from `Icon.svelte`. `IconName` is derived from the
 * keys, so a typo is a type error rather than an empty box.
 *
 * House style, matching the design: 24×24 view box, no fill, `currentColor`
 * stroke at 1.9, round caps and joins. `sw` overrides the weight for the few
 * glyphs that need it (a check mark at 1.9 reads as a hairline).
 *
 * `filled` inverts that (`currentColor` fill, no stroke) and exists ONLY for
 * third-party brand marks, which are supplied as solid shapes and cannot be
 * redrawn as 1.9 strokes without ceasing to be the mark. Do not reach for it
 * to draw a house glyph; a filled icon beside the stroked set reads as an
 * imported logo, which is exactly right for a logo and wrong for anything else.
 */
export type IconDef = { body: string; sw?: number; filled?: boolean };

export const ICONS = {
	home: { body: '<path d="M4 10.5L12 4l8 6.5V19a1 1 0 01-1 1h-4.5v-5.5h-5V20H5a1 1 0 01-1-1z"/>' },
	settings: {
		body: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2"/><circle cx="9" cy="17" r="2"/>'
	},
	/** The phone tab bar's Settings tab; the sidebar keeps the sliders. */
	gear: {
		body: '<path d="M18.50 9.99 20.87 10.48 20.87 13.52 18.50 14.01 18.01 15.17 19.35 17.20 17.20 19.35 15.17 18.01 14.01 18.50 13.52 20.87 10.48 20.87 9.99 18.50 8.83 18.01 6.80 19.35 4.65 17.20 5.99 15.17 5.50 14.01 3.13 13.52 3.13 10.48 5.50 9.99 5.99 8.83 4.65 6.80 6.80 4.65 8.83 5.99 9.99 5.50 10.48 3.13 13.52 3.13 14.01 5.50 15.17 5.99 17.20 4.65 19.35 6.80 18.01 8.83Z"/><circle cx="12" cy="12" r="2.8"/>'
	},
	calendar: {
		body: '<rect x="4" y="5" width="16" height="15" rx="2"/><path d="M4 10h16M9 3v4M15 3v4"/>'
	},
	search: { body: '<circle cx="11" cy="11" r="7"/><path d="M20 20l-3.6-3.6"/>' },
	lock: {
		body: '<rect x="5" y="11" width="14" height="9" rx="2"/><path d="M8 11V8a4 4 0 018 0v3"/>'
	},
	globe: {
		body: '<circle cx="12" cy="12" r="8"/><path d="M4 12h16M12 4a13 13 0 010 16 13 13 0 010-16z"/>'
	},
	doc: {
		body: '<path d="M14 3H7a2 2 0 00-2 2v14a2 2 0 002 2h10a2 2 0 002-2V8z"/><path d="M14 3v5h5M9 13h6M9 17h4"/>'
	},
	comment: { body: '<path d="M20 12a7 7 0 01-7 7H8l-4 3v-4.5A7 7 0 0111 5h2a7 7 0 017 7z"/>' },
	code: { body: '<path d="M8.5 7.5L4 12l4.5 4.5M15.5 7.5L20 12l-4.5 4.5"/>' },
	clock: { body: '<circle cx="12" cy="12" r="8"/><path d="M12 8v4.5l3 1.8"/>' },
	plus: { body: '<path d="M12 5v14M5 12h14"/>' },
	copy: {
		body: '<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M15 9V6a2 2 0 00-2-2H6a2 2 0 00-2 2v7a2 2 0 002 2h3"/>'
	},
	check: { body: '<path d="M5 12.5l4.5 4.5L19 7"/>', sw: 2.4 },
	inbox: {
		body: '<path d="M3 13h4l2 3h6l2-3h4"/><path d="M5.5 5h13l2.5 8v4a2 2 0 01-2 2H5a2 2 0 01-2-2v-4z"/>'
	},
	tag: { body: '<path d="M3 12V5a2 2 0 012-2h7l9 9-9 9z"/><circle cx="7.5" cy="7.5" r="1.4"/>' },
	key: {
		body: '<circle cx="8" cy="15" r="4"/><path d="M11 12l8-8 2 2-2 2 2 2-3 3-2-2-2 2"/>'
	},
	bot: {
		body: '<rect x="4" y="8" width="16" height="12" rx="3"/><path d="M12 4v4M9 14h.01M15 14h.01"/>'
	},
	board: { body: '<rect x="3" y="4" width="18" height="16" rx="2"/><path d="M9 4v16M15 4v11"/>' },
	filter: { body: '<path d="M4 6h16M7 12h10M10 18h4"/>' },
	menu: { body: '<path d="M4 7h16M4 12h16M4 17h16"/>' },
	x: { body: '<path d="M6 6l12 12M18 6L6 18"/>' },
	warn: { body: '<path d="M12 4l9 16H3z"/><path d="M12 10v4M12 17.2h.01"/>' },
	info: { body: '<circle cx="12" cy="12" r="8"/><path d="M12 11v5M12 8.2h.01"/>' },
	history: {
		body: '<path d="M3.5 12a8.5 8.5 0 106-8.1"/><path d="M3 3v5h5M12 8v4.5l3 1.8"/>'
	},
	arrow: { body: '<path d="M5 12h13M13 6l6 6-6 6"/>' },
	shield: {
		body: '<path d="M12 3l7 3v5.5c0 4.2-2.9 7.6-7 8.5-4.1-.9-7-4.3-7-8.5V6z"/><path d="M9 12.2l2 2 4-4.2"/>'
	},

	// --- beyond the mockups: the live app needs these -----------------------
	trash: {
		body: '<path d="M4 7h16M10 7V5a1 1 0 011-1h2a1 1 0 011 1v2M6 7l1 12a2 2 0 002 2h6a2 2 0 002-2l1-12"/>'
	},
	more: {
		body: '<circle cx="5" cy="12" r="1.4"/><circle cx="12" cy="12" r="1.4"/><circle cx="19" cy="12" r="1.4"/>'
	},
	chevron: { body: '<path d="M6 9l6 6 6-6"/>' },
	sun: {
		body: '<circle cx="12" cy="12" r="4"/><path d="M12 3v2M12 19v2M3 12h2M19 12h2M5.6 5.6l1.4 1.4M17 17l1.4 1.4M18.4 5.6L17 7M7 17l-1.4 1.4"/>'
	},
	moon: { body: '<path d="M20 14.5A8.5 8.5 0 019.5 4a8.5 8.5 0 1010.5 10.5z"/>' },
	logout: {
		body: '<path d="M9 21H6a2 2 0 01-2-2V5a2 2 0 012-2h3"/><path d="M16 17l5-5-5-5M21 12H9"/>'
	},
	archive: {
		body: '<rect x="3" y="4" width="18" height="5" rx="1.5"/><path d="M5 9v10a2 2 0 002 2h10a2 2 0 002-2V9M10 13h4"/>'
	},
	user: { body: '<circle cx="12" cy="8" r="4"/><path d="M4.5 20a7.5 7.5 0 0115 0"/>' },
	drag: {
		body: '<circle cx="9" cy="6" r="1.3"/><circle cx="15" cy="6" r="1.3"/><circle cx="9" cy="12" r="1.3"/><circle cx="15" cy="12" r="1.3"/><circle cx="9" cy="18" r="1.3"/><circle cx="15" cy="18" r="1.3"/>'
	},
	detach: {
		body: '<path d="M9 15l6-6"/><path d="M11 6l1.5-1.5a4 4 0 015.7 5.7L16.5 12M12.5 18L11 19.5a4 4 0 01-5.7-5.7L7 12"/>'
	},
	link: {
		body: '<path d="M10 13a5 5 0 007.54.54l3-3a5 5 0 00-7.07-7.07l-1.72 1.71"/><path d="M14 11a5 5 0 00-7.54-.54l-3 3a5 5 0 007.07 7.07l1.71-1.71"/>'
	},
	// A paperclip, distinct from `link`: that one is a chain (a reference to
	// another object in the app), this one is a file riding along with it.
	clip: {
		body: '<path d="M20 11.5l-8.2 8.2a5 5 0 01-7.1-7.1l8.6-8.6a3.4 3.4 0 014.8 4.8l-8.5 8.5a1.8 1.8 0 01-2.5-2.5l7.9-7.9"/>'
	},
	download: {
		body: '<path d="M12 4v11M7.5 10.5L12 15l4.5-4.5"/><path d="M5 19h14"/>'
	},
	image: {
		body: '<rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="8.5" cy="10" r="1.5"/><path d="M21 16l-5-5-9 8"/>'
	},
	// The only brand mark in the set, and the only `filled` glyph; see the note
	// on IconDef. GitHub's own artwork, unaltered apart from being expressed in
	// this sprite's 24×24 box; a trademark stays recognisable or it is not the
	// mark, so it is NOT redrawn to house stroke weight.
	github: {
		filled: true,
		body: '<path d="M12 .5C5.73.5.5 5.73.5 12c0 5.08 3.29 9.39 7.86 10.91.58.11.79-.25.79-.56 0-.28-.01-1.02-.02-2-3.2.7-3.88-1.54-3.88-1.54-.52-1.33-1.28-1.68-1.28-1.68-1.05-.71.08-.7.08-.7 1.16.08 1.77 1.19 1.77 1.19 1.03 1.76 2.7 1.25 3.36.96.1-.75.4-1.25.73-1.54-2.55-.29-5.24-1.28-5.24-5.68 0-1.25.45-2.28 1.19-3.08-.12-.29-.52-1.46.11-3.05 0 0 .97-.31 3.18 1.18a11 11 0 015.79 0c2.21-1.49 3.18-1.18 3.18-1.18.63 1.59.23 2.76.11 3.05.74.8 1.19 1.83 1.19 3.08 0 4.41-2.69 5.39-5.25 5.67.41.36.78 1.06.78 2.14 0 1.55-.01 2.79-.01 3.17 0 .31.21.68.8.56A11.51 11.51 0 0023.5 12C23.5 5.73 18.27.5 12 .5z"/>'
	}
} satisfies Record<string, IconDef>;

export type IconName = keyof typeof ICONS;

/**
 * The same set as an array, for the sprite to iterate.
 *
 * `satisfies` above keeps each entry at its literal type (which is what makes
 * `IconName` a union of the real names rather than `string`), but it also means
 * `sw` is absent from the type of every icon that does not set it. Widening
 * once here gives the sprite a uniform `IconDef` without weakening the union.
 */
export const ICON_LIST: Array<{ name: IconName; def: IconDef }> = Object.entries(ICONS).map(
	([name, def]) => ({ name: name as IconName, def })
);
