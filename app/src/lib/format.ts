/**
 * Date and name formatting for the UI.
 *
 * Every string these produce is a machine value shown to a person (a time, a
 * size, a count), so the UI sets them with tabular figures: columns of them
 * line up without needing a monospace face.
 */

const MINUTE = 60_000;
const HOUR = 60 * MINUTE;
const DAY = 24 * HOUR;

const MONTHS = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

function pad(n: number): string {
	return String(n).padStart(2, '0');
}

function sameDay(a: Date, b: Date): boolean {
	return (
		a.getFullYear() === b.getFullYear() &&
		a.getMonth() === b.getMonth() &&
		a.getDate() === b.getDate()
	);
}

/**
 * Feed timestamps: `14:02` for today, `Aug 2` for this year, `Aug 2, 2025`
 * beyond it. Reading a feed, the useful question for a recent event is "when
 * today" and for an old one "which day", never both.
 */
export function eventTime(value: Date | string, now = new Date()): string {
	const date = toDate(value);
	if (sameDay(date, now)) return clockTime(date);
	if (date.getFullYear() === now.getFullYear())
		return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
	return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** Time of day: `14:02`. */
export function clockTime(value: Date | string): string {
	const date = toDate(value);
	return `${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** Newest first, the order a list shows them in. */
export const DAY_PERIODS = ['Today', 'Yesterday', 'Last 7 days', 'Earlier'] as const;
export type DayPeriod = (typeof DAY_PERIODS)[number];

/** The heading a list ordered by time files something under. */
export function dayPeriod(value: Date | string, now = new Date()): DayPeriod {
	const date = toDate(value);
	if (sameDay(date, now)) return 'Today';
	if (sameDay(date, new Date(now.getTime() - DAY))) return 'Yesterday';
	return now.getTime() - date.getTime() < 7 * DAY ? 'Last 7 days' : 'Earlier';
}

/**
 * List-row ages: `2h`, `yesterday`, `Aug 2`. Shorter than eventTime because it
 * sits at the end of a row that is mostly title.
 */
export function compactAge(value: Date | string, now = new Date()): string {
	const date = toDate(value);
	const delta = now.getTime() - date.getTime();
	if (delta < MINUTE) return 'just now';
	if (delta < HOUR) return `${Math.floor(delta / MINUTE)}m`;
	if (sameDay(date, now)) return `${Math.floor(delta / HOUR)}h`;
	const yesterday = new Date(now.getTime() - DAY);
	if (sameDay(date, yesterday)) return 'yesterday';
	if (date.getFullYear() === now.getFullYear())
		return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
	return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/**
 * When something happened, as words that follow a verb: `just now`,
 * `1 minute ago`, `3 hours ago`, `yesterday`, `on Aug 2`, `on Aug 2, 2025`.
 */
export function timeAgo(value: Date | string, now = new Date()): string {
	const date = toDate(value);
	const delta = now.getTime() - date.getTime();
	if (delta < MINUTE) return 'just now';
	if (delta < HOUR) return plural(Math.floor(delta / MINUTE), 'minute') + ' ago';
	if (sameDay(date, now)) return plural(Math.floor(delta / HOUR), 'hour') + ' ago';
	if (sameDay(date, new Date(now.getTime() - DAY))) return 'yesterday';
	if (date.getFullYear() === now.getFullYear())
		return `on ${MONTHS[date.getMonth()]} ${date.getDate()}`;
	return `on ${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

function plural(n: number, unit: string): string {
	return `${n} ${unit}${n === 1 ? '' : 's'}`;
}

/** `2026-08-06`: the metadata rail's due date. */
export function isoDate(value: Date | string): string {
	const date = toDate(value);
	return `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;
}

/** `2026-08-01 09:14`: the metadata rail's created stamp. */
export function isoDateTime(value: Date | string): string {
	const date = toDate(value);
	return `${isoDate(date)} ${pad(date.getHours())}:${pad(date.getMinutes())}`;
}

/** For `<time datetime>`, which wants the unambiguous machine form. */
export function isoInstant(value: Date | string): string {
	return toDate(value).toISOString();
}

/**
 * File sizes: `842 B`, `13.6 KB`, `2.1 MB`.
 *
 * Decimal units, matching what an operating system's file browser shows:
 * someone comparing this against the file they just picked should see the same
 * number, and being right about IEC prefixes would only make them disagree.
 */
export function fileSize(bytes: number): string {
	if (bytes < 1000) return `${bytes} B`;
	const units = ['KB', 'MB', 'GB', 'TB'];
	let value = bytes / 1000;
	let unit = 0;
	while (value >= 1000 && unit < units.length - 1) {
		value /= 1000;
		unit += 1;
	}
	// One decimal below 10 (`2.1 MB`), none above it (`842 KB`); the extra digit
	// stops mattering exactly when the leading ones carry the magnitude.
	return `${value < 10 ? value.toFixed(1) : Math.round(value)} ${units[unit]}`;
}

/**
 * A due date as a card shows it: `Today`, `Tomorrow`, `Dec 18`, or
 * `Dec 18, 2027` outside this year. A due date is a day, not an instant, so
 * no clock time ever appears.
 */
export function dueLabel(value: Date | string, now = new Date()): string {
	const date = toDate(value);
	if (sameDay(date, now)) return 'Today';
	if (sameDay(date, new Date(now.getTime() + DAY))) return 'Tomorrow';
	if (sameDay(date, new Date(now.getTime() - DAY))) return 'Yesterday';
	if (date.getFullYear() === now.getFullYear())
		return `${MONTHS[date.getMonth()]} ${date.getDate()}`;
	return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

/** A calendar date in words, always with the year: `Dec 4, 2026`. */
export function longDate(value: Date | string): string {
	const date = toDate(value);
	return `${MONTHS[date.getMonth()]} ${date.getDate()}, ${date.getFullYear()}`;
}

export type DueState = 'none' | 'later' | 'soon' | 'overdue';

/**
 * Which treatment a due date gets on a card.
 *
 * Note what is NOT here: an "alert" state. The design is explicit that an
 * overdue card is late, not broken; magenta stays reserved for the 409 and
 * for destructive actions, so `overdue` is carried by weight and full ink
 * (`.due--over`) instead of by hue.
 */
export function dueState(value: Date | string | null, now = new Date()): DueState {
	if (!value) return 'none';
	const delta = toDate(value).getTime() - now.getTime();
	if (delta < 0) return 'overdue';
	if (delta < 3 * DAY) return 'soon';
	return 'later';
}

/**
 * Avatar initials.
 *
 * Two words give their initials (`Ada Chen` → `AC`); one word gives its
 * first two letters (`claude` → `CL`, `ci-runner` → `CI`). Deliberately simple
 * and total: every principal has to get a legible pair of characters, and the
 * shape of the avatar, not its letters, is what distinguishes a human from an
 * agent.
 */
export function initials(displayName: string): string {
	const words = displayName.trim().split(/\s+/).filter(Boolean);
	if (words.length === 0) return '??';
	if (words.length >= 2) return (words[0][0] + words[1][0]).toUpperCase();
	return words[0].slice(0, 2).toUpperCase().padEnd(2, words[0][0].toUpperCase());
}

function toDate(value: Date | string): Date {
	return value instanceof Date ? value : new Date(value);
}
