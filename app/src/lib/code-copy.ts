import type { Action } from 'svelte/action';

/**
 * The copy button on a code block, shared by the two surfaces that draw code
 * blocks: the read-only renderer (render.ts, as markup) and the editor (its
 * code block node view, as a DOM node). One markup string, so the two cannot
 * drift apart.
 *
 * Safe as `innerHTML`: a module constant, never document content.
 */
export const COPY_BUTTON_HTML =
	'<button type="button" class="btn btn--sm btn--ghost btn--icon codecopy" contenteditable="false" ' +
	'aria-label="Copy code" title="Copy code"><svg aria-hidden="true"><use href="#i-copy"/></svg></button>';

const COPIED_MS = 1500;
const timers = new WeakMap<HTMLElement, ReturnType<typeof setTimeout>>();

/**
 * Put `text` on the clipboard and show it on `button` for a moment.
 *
 * Clipboard access can be refused (an insecure origin, or the browser said
 * no); the button then stays as it was, because claiming a copy that did not
 * happen is worse than doing nothing.
 */
export async function copyCode(button: HTMLElement, text: string): Promise<void> {
	try {
		await navigator.clipboard.writeText(text);
	} catch {
		return;
	}
	setCopied(button, true);
	clearTimeout(timers.get(button));
	timers.set(
		button,
		setTimeout(() => setCopied(button, false), COPIED_MS)
	);
}

function setCopied(button: HTMLElement, copied: boolean): void {
	button.classList.toggle('is-copied', copied);
	const label = copied ? 'Copied' : 'Copy code';
	button.setAttribute('aria-label', label);
	button.title = label;
	button.querySelector('use')?.setAttribute('href', copied ? '#i-check' : '#i-copy');
}

/**
 * For rendered markdown (`{@html}`), where the buttons arrive as markup and
 * cannot carry their own listeners: one delegated listener on the container.
 * The code is read from the block the button sits in, at click time.
 */
export const codeCopy: Action<HTMLElement> = (node) => {
	const onClick = (event: MouseEvent) => {
		const button = (event.target as Element | null)?.closest<HTMLElement>('.codecopy');
		if (!button || !node.contains(button)) return;
		const code = button.closest('.codeblock')?.querySelector('code');
		if (code) void copyCode(button, code.textContent ?? '');
	};
	node.addEventListener('click', onClick);
	return { destroy: () => node.removeEventListener('click', onClick) };
};
