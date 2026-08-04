/**
 * Theme and accent are two independent axes set as attributes on `<html>`:
 *
 *     data-theme   dark | light           the GROUND
 *     data-accent  per-theme | violet | cyan   the ACCENT FAMILY
 *
 * They are deliberately orthogonal in tokens.css, so either can be swapped at
 * runtime without touching the other.
 *
 * The choice is stored in a cookie rather than localStorage because the SERVER
 * paints the theme: hooks.server.ts reads the cookie and writes the attributes
 * into the HTML before it is sent. localStorage is not readable there, which
 * would mean every navigation starting on the wrong ground and correcting
 * itself after hydration.
 */
export type Theme = 'dark' | 'light';
export type Accent = 'per-theme' | 'violet' | 'cyan';

const YEAR = 60 * 60 * 24 * 365;

function persist(name: string, value: string): void {
	document.cookie = `${name}=${value};path=/;max-age=${YEAR};samesite=lax`;
}

export function currentTheme(): Theme {
	return document.documentElement.dataset.theme === 'light' ? 'light' : 'dark';
}

export function currentAccent(): Accent {
	const value = document.documentElement.dataset.accent;
	return value === 'violet' || value === 'cyan' ? value : 'per-theme';
}

export function setTheme(theme: Theme): void {
	document.documentElement.dataset.theme = theme;
	persist('hb_theme', theme);
}

export function setAccent(accent: Accent): void {
	document.documentElement.dataset.accent = accent;
	persist('hb_accent', accent);
}
