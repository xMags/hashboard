/**
 * Transient failure messages for things that happen away from a form — a card
 * move the server rejected, a token that could not be revoked.
 *
 * Deliberately not used for success: the app confirms success by showing the
 * new state (the card is in the new column, the chip says "copied"). A toast
 * that says "saved" is a second, weaker copy of information already on screen.
 */
export type Toast = { id: number; message: string; kind: 'alert' | 'info' };

let nextId = 0;

class Toasts {
	items = $state<Toast[]>([]);

	push(message: string, kind: Toast['kind'] = 'alert', ttl = 5000): void {
		const id = nextId++;
		this.items.push({ id, message, kind });
		setTimeout(() => this.dismiss(id), ttl);
	}

	dismiss(id: number): void {
		this.items = this.items.filter((t) => t.id !== id);
	}
}

export const toasts = new Toasts();
