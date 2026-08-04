import type { Action } from 'svelte/action';

/**
 * Sticky that never clips.
 *
 * A sticky side rail should sit motionless at its natural resting offset —
 * any gap between `top` and where it already rests becomes visible travel on
 * the first pixels of scroll. But when the rail is TALLER than the viewport
 * allows, a motionless pin makes its bottom unreachable forever. Those two
 * wants are irreconcilable in the strict case, so this action takes the only
 * sensible middle: keep the CSS-declared `top` (the natural offset) whenever
 * the element fits below it, and otherwise lower the pin to exactly
 * `viewport − height − gap`, so the rail scrolls just enough for its bottom
 * to come into reach, then sticks.
 *
 * The CSS stays the source of truth for the preferred offset — this reads
 * the declared `top` once and only ever overrides it downward, clearing the
 * override the moment the element fits again (window grown, content shrunk).
 */
export const stickyFit: Action<HTMLElement> = (node) => {
	const BOTTOM_GAP = 16;
	const preferred = parseFloat(getComputedStyle(node).top) || 0;

	const update = () => {
		const fits = window.innerHeight - node.offsetHeight - BOTTOM_GAP;
		node.style.top = fits < preferred ? `${fits}px` : '';
	};

	update();
	const observer = new ResizeObserver(update);
	observer.observe(node);
	window.addEventListener('resize', update);

	return {
		destroy() {
			observer.disconnect();
			window.removeEventListener('resize', update);
		}
	};
};
