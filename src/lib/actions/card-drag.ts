import type { Action } from 'svelte/action';

export type CardDrop = {
	cardId: string;
	fromColumnId: string;
	toColumnId: string;
	/** Neighbours in the TARGET column, already excluding the dragged card. */
	prevId: string | null;
	nextId: string | null;
	/** Final index in the target column, for the optimistic reorder. */
	index: number;
};

export type CardDragOptions = {
	onDrop: (drop: CardDrop) => void;
	/** Turned off while the card overlay is open. */
	enabled?: boolean;
};

/** Pixels of pointer travel before a press becomes a drag rather than a click. */
const THRESHOLD = 5;
/** How close to the edge before the board scrolls itself. */
const EDGE = 72;
const EDGE_SPEED = 18;

/**
 * Card drag-and-drop for a board.
 *
 * Pointer events rather than HTML5 drag-and-drop: the native API cannot style
 * its drag image to match the design, fires no events over invalid targets, and
 * behaves differently enough on touch to need a second implementation anyway.
 *
 * The drop indicator is created and moved as a real DOM node rather than as
 * reactive state. A board can hold a hundred cards, and re-rendering the whole
 * column tree on every pointermove — sixty times a second — is the difference
 * between a drag that feels attached to your finger and one that lags behind
 * it. Nothing here is reactive until the drop actually happens.
 */
export const cardDrag: Action<HTMLElement, CardDragOptions> = (root, initial) => {
	let options = initial;

	let origin: { x: number; y: number; cardId: string; fromColumnId: string } | null = null;
	let source: HTMLElement | null = null;
	let clone: HTMLElement | null = null;
	let slot: HTMLElement | null = null;
	let dragging = false;
	let grabOffset = { x: 0, y: 0 };
	let edgeTimer: number | null = null;

	const columnBodies = () => [...root.querySelectorAll<HTMLElement>('[data-column-body]')];

	function onPointerDown(event: PointerEvent) {
		if (options.enabled === false) return;
		// Left button only; a right-click is a context menu, not a grab.
		if (event.button !== 0) return;

		const target = event.target as HTMLElement;
		// Never start a drag from a nested control — the "add card" button and
		// the column menu live inside the same subtree.
		if (target.closest('button:not([data-card-id]), a, input, textarea')) return;

		const cardEl = target.closest<HTMLElement>('[data-card-id]');
		if (!cardEl) return;
		const columnEl = cardEl.closest<HTMLElement>('[data-column-body]');
		if (!columnEl) return;

		source = cardEl;
		origin = {
			x: event.clientX,
			y: event.clientY,
			cardId: cardEl.dataset.cardId!,
			fromColumnId: columnEl.dataset.columnBody!
		};
		const rect = cardEl.getBoundingClientRect();
		grabOffset = { x: event.clientX - rect.left, y: event.clientY - rect.top };

		window.addEventListener('pointermove', onPointerMove);
		window.addEventListener('pointerup', onPointerUp, { once: true });
		window.addEventListener('pointercancel', cancel, { once: true });
	}

	function beginDrag() {
		if (!source || !origin) return;
		dragging = true;

		const rect = source.getBoundingClientRect();
		clone = source.cloneNode(true) as HTMLElement;
		clone.classList.add('card--clone');
		clone.style.width = `${rect.width}px`;
		document.body.append(clone);

		source.classList.add('card--dragging');
		slot = document.createElement('div');
		slot.className = 'dropslot';

		// A drag that also selects text looks broken on every platform.
		document.body.style.userSelect = 'none';
	}

	function onPointerMove(event: PointerEvent) {
		if (!origin) return;
		if (!dragging) {
			if (Math.hypot(event.clientX - origin.x, event.clientY - origin.y) < THRESHOLD) return;
			beginDrag();
		}
		if (!clone) return;

		clone.style.left = `${event.clientX - grabOffset.x}px`;
		clone.style.top = `${event.clientY - grabOffset.y}px`;

		place(event.clientX, event.clientY);
		autoScroll(event.clientX);
	}

	/** Put the indicator where the card would land. */
	function place(x: number, y: number) {
		if (!slot) return;
		const body = columnBodies().find((el) => {
			const rect = el.getBoundingClientRect();
			return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
		});
		if (!body) {
			slot.remove();
			return;
		}

		const cards = [...body.querySelectorAll<HTMLElement>('[data-card-id]')].filter(
			(el) => el !== source
		);
		// Insert before the first card whose midpoint is below the pointer;
		// past all of them means the end of the column.
		const before = cards.find((el) => {
			const rect = el.getBoundingClientRect();
			return y < rect.top + rect.height / 2;
		});
		if (before) body.insertBefore(slot, before);
		else body.append(slot);
	}

	/** Drag past the edge and the board follows — columns scroll horizontally. */
	function autoScroll(x: number) {
		if (edgeTimer !== null) {
			cancelAnimationFrame(edgeTimer);
			edgeTimer = null;
		}
		const rect = root.getBoundingClientRect();
		const delta = x < rect.left + EDGE ? -EDGE_SPEED : x > rect.right - EDGE ? EDGE_SPEED : 0;
		if (delta === 0) return;
		const step = () => {
			root.scrollLeft += delta;
			edgeTimer = requestAnimationFrame(step);
		};
		edgeTimer = requestAnimationFrame(step);
	}

	function onPointerUp() {
		window.removeEventListener('pointermove', onPointerMove);
		if (!dragging || !origin || !slot?.isConnected) return cleanup();

		const body = slot.closest<HTMLElement>('[data-column-body]');
		if (!body) return cleanup();

		// Read the neighbours straight off the DOM, which already reflects where
		// the indicator sits. Splitting the children at the slot gives the
		// prev/next the move endpoint wants and the index for the optimistic
		// reorder, with no arithmetic to get wrong.
		const children = [...body.children] as HTMLElement[];
		const slotIndex = children.indexOf(slot);
		const isCard = (el: HTMLElement) => Boolean(el.dataset.cardId) && el !== source;
		const before = children.slice(0, slotIndex).filter(isCard);
		const after = children.slice(slotIndex + 1).filter(isCard);

		const drop: CardDrop = {
			cardId: origin.cardId,
			fromColumnId: origin.fromColumnId,
			toColumnId: body.dataset.columnBody!,
			prevId: before.at(-1)?.dataset.cardId ?? null,
			nextId: after[0]?.dataset.cardId ?? null,
			index: before.length
		};

		// A click fires after pointerup; without swallowing it, finishing a drag
		// would also open the card that was just dragged.
		const swallow = (e: Event) => e.stopPropagation();
		window.addEventListener('click', swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener('click', swallow, true), 0);

		cleanup();
		options.onDrop(drop);
	}

	function cancel() {
		window.removeEventListener('pointermove', onPointerMove);
		cleanup();
	}

	function cleanup() {
		if (edgeTimer !== null) cancelAnimationFrame(edgeTimer);
		edgeTimer = null;
		clone?.remove();
		slot?.remove();
		source?.classList.remove('card--dragging');
		document.body.style.userSelect = '';
		clone = null;
		slot = null;
		source = null;
		origin = null;
		dragging = false;
	}

	root.addEventListener('pointerdown', onPointerDown);

	return {
		update(next: CardDragOptions) {
			options = next;
		},
		destroy() {
			root.removeEventListener('pointerdown', onPointerDown);
			window.removeEventListener('pointermove', onPointerMove);
			cleanup();
		}
	};
};
