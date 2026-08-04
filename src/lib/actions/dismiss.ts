import type { Action } from 'svelte/action';

/**
 * Close-on-outside-interaction, for menus and popovers.
 *
 * `pointerdown` rather than `click`: a click fires only after the button is
 * released, so a menu closed on click stays open through a drag that started
 * inside it and ended outside. Capture phase, so a handler that stops
 * propagation further down cannot leave the menu stuck open.
 *
 * The listener is registered on the next frame. Registering it synchronously
 * means the very pointerdown that OPENED the menu is still propagating, and
 * the menu would close immediately.
 */
/**
 * Every open dismissable surface, outermost first.
 *
 * Escape must close ONE surface: the topmost. Both surfaces listen on
 * `document`, and `stopPropagation` is powerless there — it stops an event
 * descending to other NODES, not other listeners already bound to the same
 * node, so the sheet's handler ran alongside the menu's. A menu opened inside
 * a card overlay therefore vanished together with the overlay on one Escape.
 * Consulting the stack makes "am I on top?" the deciding question instead of
 * listener registration order.
 */
const open: symbol[] = [];

export const dismissable: Action<HTMLElement, () => void> = (node, close) => {
	let onClose = close;
	let armed = false;
	const arm = requestAnimationFrame(() => (armed = true));
	const id = Symbol('dismissable');
	open.push(id);

	const onPointerDown = (event: PointerEvent) => {
		if (!armed) return;
		if (node.contains(event.target as Node)) return;
		onClose();
	};

	const onKeyDown = (event: KeyboardEvent) => {
		if (event.key !== 'Escape') return;
		// Not the topmost surface: the one above this owns the keystroke.
		if (open[open.length - 1] !== id) return;
		event.stopPropagation();
		onClose();
	};

	document.addEventListener('pointerdown', onPointerDown, true);
	document.addEventListener('keydown', onKeyDown);

	return {
		update: (next: () => void) => (onClose = next),
		destroy() {
			const index = open.indexOf(id);
			if (index !== -1) open.splice(index, 1);
			cancelAnimationFrame(arm);
			document.removeEventListener('pointerdown', onPointerDown, true);
			document.removeEventListener('keydown', onKeyDown);
		}
	};
};

/**
 * Move focus into a newly opened surface, and put it back where it came from
 * on close. Without this a keyboard user opening a dialog is left with focus
 * on a button that is now behind a scrim.
 */
/**
 * What to focus, best first. Tried GROUP BY GROUP, which is the whole point:
 * one `querySelector` with all of these comma-joined returns whatever matches
 * first in DOCUMENT order, not the first group that matches. A sheet renders
 * its close button above its form, so the single-call version handed focus to
 * Close every time — and Enter, the natural next keystroke, dismissed the
 * dialog instead of submitting it. Within a group document order is the right
 * tiebreak: the first field is the one you want.
 */
const FOCUS_TARGETS = [
	'[data-autofocus]',
	'input:not([type=hidden]), textarea, select',
	'button, [tabindex]:not([tabindex="-1"])'
];

export const autofocus: Action<HTMLElement> = (node) => {
	const previous = document.activeElement as HTMLElement | null;
	let target: HTMLElement | null = null;
	for (const selector of FOCUS_TARGETS) {
		target = node.querySelector<HTMLElement>(selector);
		if (target) break;
	}
	(target ?? node).focus();

	return {
		destroy() {
			previous?.focus?.();
		}
	};
};
