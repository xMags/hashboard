import type { Action } from 'svelte/action';

/**
 * Publishes where an element naturally rests on the page, as `--fit-top` on
 * the element itself, so its CSS can pin it there (`position: sticky; top:
 * var(--fit-top)`) and cap it to the rest of the window (`max-height:
 * calc(100vh - var(--fit-top) - gap)`).
 *
 * The side rails on the document and card pages do the same from a sum of
 * constant chrome heights. This is for a panel whose offset is content: on
 * Home it sits under the summary figures (and the welcome box while there
 * are no boards), whose height changes with the window width.
 *
 * Measured from the PARENT's box, not the element's: once the element is
 * stuck, its own rect reports the pin, which is the value being computed.
 * The parent must therefore start where the element does (a grid or flex row
 * aligned to the start), which is how it is used.
 */
export const fitViewport: Action<HTMLElement> = (node) => {
	const parent = node.parentElement;
	if (!parent) return;
	let published = -1;

	const measure = () => {
		const top = Math.round(parent.getBoundingClientRect().top + window.scrollY);
		// Write only real changes: the property feeds layout, and rewriting the
		// same value would invalidate style for nothing.
		if (top === published) return;
		published = top;
		node.style.setProperty('--fit-top', `${top}px`);
	};

	measure();
	// Anything above the element changing height moves it, and every such
	// change also changes the body's height; the window resize covers width
	// changes that re-wrap content without changing the body's height.
	const observer = new ResizeObserver(measure);
	observer.observe(document.body);
	window.addEventListener('resize', measure);

	return {
		destroy() {
			observer.disconnect();
			window.removeEventListener('resize', measure);
			node.style.removeProperty('--fit-top');
		}
	};
};
