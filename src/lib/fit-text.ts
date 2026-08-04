import type { Action } from 'svelte/action';

/**
 * Shrink a single-line text control's font until its content fits its box.
 *
 * An `<input>` cannot wrap, so a long value in a fixed box just clips — which
 * is how a card titled "Read the NPMplus access list docs" rendered as "Read
 * the NPMplus access lis". This steps the font down from the element's
 * styled size (read once, before any override, so the design token stays the
 * source of truth) until the content fits, and back up when it shrinks.
 *
 * The floor keeps a pathological title legible instead of vanishing; past it
 * the input clips again, which is the honest outcome for a title that long.
 *
 * The action's parameter is the text itself, purely so Svelte re-runs the fit
 * when the value changes from EITHER side — typing or a server rename. Only
 * `update` cares that it changed; nothing reads the value, so the mount
 * function does not even bind it.
 */
export const fitText: Action<HTMLElement, string> = (node) => {
	const base = parseFloat(getComputedStyle(node).fontSize);
	const FLOOR = 18;
	let lastWidth = 0;

	const fit = () => {
		let size = base;
		node.style.fontSize = `${size}px`;
		while (size > FLOOR && node.scrollWidth > node.clientWidth) {
			size -= 1;
			node.style.fontSize = `${size}px`;
		}
	};

	// Refit when the BOX resizes, not on every observed change: a font-size
	// change alters the element's height, which would re-fire the observer
	// and loop. Width is the only input the fit depends on.
	const observer = new ResizeObserver(() => {
		if (node.clientWidth === lastWidth) return;
		lastWidth = node.clientWidth;
		fit();
	});
	observer.observe(node);

	// The display font loads async; metrics measured against the fallback are
	// wrong by enough to matter at heading sizes.
	document.fonts?.ready.then(fit, () => {});

	fit();

	return {
		update: fit,
		destroy: () => observer.disconnect()
	};
};
