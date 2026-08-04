import type { Action } from 'svelte/action';

/**
 * Publishes an element's live height as a CSS custom property on its parent,
 * so its siblings can lay themselves out against a measurement instead of a
 * guess.
 *
 * For chrome whose height is a real constant — the topbar — a hand-written
 * `:root` variable is right, and cheaper. This is for the case where the
 * height is genuinely content- and width-dependent: the docbar wraps to a
 * second row whenever its title, save state, sharing controls and buttons stop
 * fitting on one line, which depends on the window, the document's title and
 * whether the doc is shared. A written-down number is wrong in half of those
 * states, and every wrong pixel lands on whatever sticks below it.
 *
 * The property goes on `parentElement` rather than `:root` so it is scoped to
 * the subtree that needs it and cannot outlive the node on another page.
 */
export const publishHeight: Action<HTMLElement, string> = (node, property) => {
	let prop = property;
	let published = -1;
	const target = node.parentElement;

	const measure = () => {
		// Ceil, not round: a published height a fraction SHORT lets the measured
		// element overlap whatever pins beneath it; a fraction long is invisible.
		const height = Math.ceil(node.getBoundingClientRect().height);
		// Publish only real changes. Anything reading this property is using it
		// to lay something out, so a write invalidates style for the subtree and
		// can come back round as another resize notification — writing the same
		// number again would keep that chain alive for no benefit.
		if (height === published) return;
		published = height;
		target?.style.setProperty(prop, `${height}px`);
	};

	measure();
	const observer = new ResizeObserver(measure);
	observer.observe(node);
	// Belt and braces over the observer, which reports the element's own box and
	// nothing else. A dropped notification — a throttled background tab, a
	// devtools viewport override — would otherwise leave a stale number
	// published for the life of the page, and everything anchored to it wrong.
	window.addEventListener('resize', measure);

	return {
		update(next: string) {
			target?.style.removeProperty(prop);
			prop = next;
			published = -1;
			measure();
		},
		destroy() {
			observer.disconnect();
			window.removeEventListener('resize', measure);
			target?.style.removeProperty(prop);
		}
	};
};
