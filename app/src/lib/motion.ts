/**
 * Motion helpers shared by the board: the card-to-overlay morph and the
 * sliding of cards around a drag.
 *
 * Everything here animates `transform` and `opacity` only, which the browser
 * composites without re-running layout or paint, and everything steps aside
 * when the visitor asks for reduced motion.
 */

/** The view-transition name that pairs a board tile with its open overlay. */
const MORPH_NAME = 'card-morph';

export function reducedMotion(): boolean {
	return matchMedia('(prefers-reduced-motion: reduce)').matches;
}

/** An element that is in the document and actually drawn (not `display: none`). */
function drawn(el: HTMLElement | null): HTMLElement | null {
	if (!el?.isConnected) return null;
	return el.checkVisibility() ? el : null;
}

/**
 * Run `update` as a view transition in which `from` (on screen now) grows or
 * shrinks into whatever `to()` returns once the update has rendered.
 *
 * The name is set on one element at a time: a view-transition name must be
 * unique in each captured state, and the tile stays mounted behind the
 * overlay, so naming both at once would abort the transition.
 *
 * Without View Transitions support, with reduced motion, or with nothing
 * drawn to morph from, `update` simply runs, so the caller never needs a
 * second code path.
 */
export async function morph(
	from: HTMLElement | null,
	update: () => Promise<void>,
	to: () => HTMLElement | null
): Promise<void> {
	const source = drawn(from);
	if (!source || typeof document.startViewTransition !== 'function' || reducedMotion()) {
		await update();
		return;
	}

	const root = document.documentElement;
	root.dataset.morph = '';
	source.style.viewTransitionName = MORPH_NAME;
	let target: HTMLElement | null = null;

	const transition = document.startViewTransition(async () => {
		source.style.viewTransitionName = '';
		await update();
		target = drawn(to());
		if (target) target.style.viewTransitionName = MORPH_NAME;
	});

	transition.finished.finally(() => {
		if (target) target.style.viewTransitionName = '';
		delete root.dataset.morph;
	});
	// The caller continues once the new state is in place, not when the
	// animation ends: the page is usable while it plays.
	await transition.updateCallbackDone.catch(() => {});
}

/**
 * FLIP: measure, mutate, then animate each element from where it was to where
 * it now is. Used to slide cards aside as the drop gap moves through a column.
 *
 * Rects are read before the in-flight animations are cancelled, so a card
 * that is mid-slide when the gap moves again starts from where it visibly is
 * rather than jumping to its old resting place first.
 */
const sliding = new WeakMap<Element, Animation>();

export function slide(elements: HTMLElement[], mutate: () => void, duration = 180): void {
	if (reducedMotion()) {
		mutate();
		return;
	}
	const before = new Map(elements.map((el) => [el, el.getBoundingClientRect()]));
	for (const el of elements) sliding.get(el)?.cancel();

	mutate();

	for (const el of elements) {
		const was = before.get(el);
		if (!was || !el.isConnected) continue;
		const now = el.getBoundingClientRect();
		const dx = was.left - now.left;
		const dy = was.top - now.top;
		if (Math.abs(dx) < 0.5 && Math.abs(dy) < 0.5) continue;
		sliding.set(
			el,
			el.animate([{ transform: `translate(${dx}px, ${dy}px)` }, { transform: 'none' }], {
				duration,
				easing: 'cubic-bezier(.2, 0, 0, 1)'
			})
		);
	}
}
