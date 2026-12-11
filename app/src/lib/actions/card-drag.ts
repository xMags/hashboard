import { tick } from 'svelte';
import type { Action } from 'svelte/action';
import { reducedMotion, slide } from '$lib/motion';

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
 * column tree on every pointermove (sixty times a second) is the difference
 * between a drag that feels attached to your finger and one that lags behind
 * it. Nothing here is reactive until the drop actually happens.
 *
 * The gap the card would land in is a card-sized slot, and the picked-up card
 * leaves the flow while the slot takes its place, so lifting a card moves
 * nothing. As the slot travels, the cards around it slide aside (`slide`, a
 * FLIP over the columns involved). On release the card glides from under the
 * pointer into its new place.
 */
export const cardDrag: Action<HTMLElement, CardDragOptions> = (root, initial) => {
	let options = initial;

	let origin: { x: number; y: number; cardId: string; fromColumnId: string } | null = null;
	let source: HTMLElement | null = null;
	let clone: HTMLElement | null = null;
	let slot: HTMLElement | null = null;
	let dragging = false;
	let grabOffset = { x: 0, y: 0 };
	/** The card's neighbours when it was picked up, to recognise a drop back home. */
	let home: { columnId: string; prevId: string | null; nextId: string | null } | null = null;
	let edgeTimer: number | null = null;

	const columnBodies = () => [...root.querySelectorAll<HTMLElement>('[data-column-body]')];

	function onPointerDown(event: PointerEvent) {
		if (options.enabled === false) return;
		// Left button only; a right-click is a context menu, not a grab.
		if (event.button !== 0) return;

		const target = event.target as HTMLElement;
		// Never start a drag from a nested control: the "add card" button and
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
		clone.style.left = `${rect.left}px`;
		clone.style.top = `${rect.top}px`;
		document.body.append(clone);

		const siblings = cardsIn(source.parentElement!);
		const at = siblings.indexOf(source);
		home = {
			columnId: origin.fromColumnId,
			prevId: siblings[at - 1]?.dataset.cardId ?? null,
			nextId: siblings[at + 1]?.dataset.cardId ?? null
		};

		// The slot takes the card's exact place and height before the card
		// leaves the flow, so nothing moves at the moment of pickup.
		slot = document.createElement('div');
		slot.className = 'dropslot';
		slot.style.height = `${rect.height}px`;
		source.before(slot);
		source.classList.add('card--dragging');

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

	/** The cards of one column in order, without the one being dragged. */
	function cardsIn(body: Element): HTMLElement[] {
		return [...body.querySelectorAll<HTMLElement>('[data-card-id]')].filter((el) => el !== source);
	}

	/**
	 * Move the slot to where the card would land. Off every column it goes
	 * back to the card's own place: the gap never vanishes mid-drag (which
	 * would make a column jump), and releasing there changes nothing.
	 */
	function place(x: number, y: number) {
		if (!slot || !source) return;
		const body = columnBodies().find((el) => {
			const rect = el.getBoundingClientRect();
			return x >= rect.left && x <= rect.right && y >= rect.top && y <= rect.bottom;
		});

		let parent: Element;
		let before: Element | null;
		if (!body) {
			parent = source.parentElement!;
			before = source;
		} else {
			parent = body;
			// Before the first card whose midpoint is below the pointer; past
			// all of them means the end of the column. Measured against
			// layout positions, not mid-slide ones, so a sliding card cannot
			// make the slot flicker between two places.
			before =
				cardsIn(body).find((el) => {
					const rect = el.getBoundingClientRect();
					const shift = new DOMMatrixReadOnly(getComputedStyle(el).transform).m42;
					return y < rect.top - shift + rect.height / 2;
				}) ?? null;
		}

		// Already there: the common case on almost every pointermove.
		if (slot.parentElement === parent && nextCard(slot) === before) return;

		const from = slot.parentElement;
		const affected = [...cardsIn(parent), ...(from && from !== parent ? cardsIn(from) : [])];
		slide(affected, () => {
			if (before) parent.insertBefore(slot!, before);
			else parent.append(slot!);
		});
	}

	/** The next card after `el`, skipping the hidden source itself. */
	function nextCard(el: Element): Element | null {
		let next = el.nextElementSibling;
		while (next && next === source) next = next.nextElementSibling;
		return next && (next as HTMLElement).dataset.cardId ? next : null;
	}

	/** Drag past the edge and the board follows: columns scroll horizontally. */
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

		const prevId = before.at(-1)?.dataset.cardId ?? null;
		const nextId = after[0]?.dataset.cardId ?? null;
		const columnId = body.dataset.columnBody!;
		const landed = clone?.getBoundingClientRect() ?? null;

		// Dropped back where it came from: nothing to save, and no request
		// whose answer would only rewrite the same position.
		if (home && columnId === home.columnId && prevId === home.prevId && nextId === home.nextId) {
			settle(origin.cardId, landed);
			cleanup();
			return;
		}

		const drop: CardDrop = {
			cardId: origin.cardId,
			fromColumnId: origin.fromColumnId,
			toColumnId: columnId,
			prevId,
			nextId,
			index: before.length
		};

		// A click fires after pointerup; without swallowing it, finishing a drag
		// would also open the card that was just dragged.
		const swallow = (e: Event) => e.stopPropagation();
		window.addEventListener('click', swallow, { capture: true, once: true });
		setTimeout(() => window.removeEventListener('click', swallow, true), 0);

		cleanup();
		options.onDrop(drop);
		settle(drop.cardId, landed);
	}

	/**
	 * Glide the dropped card from where the clone was into its new place.
	 * Runs after the next render, which is when the optimistic reorder has
	 * put the card's own element there.
	 */
	function settle(cardId: string, from: DOMRect | null) {
		if (!from || reducedMotion()) return;
		tick().then(() => {
			const el = root.querySelector<HTMLElement>(`[data-card-id="${CSS.escape(cardId)}"]`);
			if (!el) return;
			const to = el.getBoundingClientRect();
			el.animate(
				[
					{
						transform: `translate(${from.left - to.left}px, ${from.top - to.top}px) rotate(1.5deg) scale(1.02)`
					},
					{ transform: 'none' }
				],
				{ duration: 220, easing: 'cubic-bezier(.2, 0, 0, 1)' }
			);
		});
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
		home = null;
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
