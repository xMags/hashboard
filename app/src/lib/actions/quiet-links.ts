import { preloadData } from '$app/navigation';
import type { Action } from 'svelte/action';

/** How long the mouse rests on a link before its page starts loading. */
const PRELOAD_DELAY_MS = 40;

/** What keeps a link a link, to focus and to assistive tech, without its address. */
const STAND_INS = { role: 'link', tabindex: '0' };

/**
 * Keep the browser from showing a link's address in the window corner on hover.
 *
 * The browser shows it for whatever `href` is under the mouse, and offers no
 * way to turn that off. So a link gives up its `href` while the mouse only
 * rests on it, and gets it back the moment anything is pressed: opening it,
 * opening it in a new tab, copying its address and dragging it all still work.
 *
 * Links to other sites keep theirs, because where those lead is worth seeing.
 */
export const quietLinks: Action<HTMLElement> = (root) => {
	let quiet: { link: HTMLAnchorElement; href: string; added: string[] } | null = null;
	let preloadTimer: ReturnType<typeof setTimeout> | undefined;

	function onPointerMove(event: PointerEvent) {
		// Touch and pen have no hover, and a held button means a press or a drag.
		if (event.pointerType !== 'mouse' || event.buttons) return;

		const link = (event.target as Element).closest('a');
		if (link === quiet?.link) return;

		restore();
		if (link && isInternal(link)) silence(link);
	}

	function silence(link: HTMLAnchorElement) {
		const href = link.getAttribute('href')!;
		const added = Object.keys(STAND_INS).filter((name) => !link.hasAttribute(name));

		for (const name of added) link.setAttribute(name, STAND_INS[name as keyof typeof STAND_INS]);
		link.removeAttribute('href');
		quiet = { link, href, added };

		if (leadsElsewhere(href)) preloadTimer = setTimeout(() => preload(href), PRELOAD_DELAY_MS);
	}

	function restore() {
		clearTimeout(preloadTimer);
		if (!quiet) return;

		const { link, href, added } = quiet;
		quiet = null;
		// A re-render may have given it a new address meanwhile; that one wins.
		if (!link.hasAttribute('href')) link.setAttribute('href', href);
		for (const name of added) link.removeAttribute(name);
	}

	// Capture phase: the address has to be back before anyone acts on the press.
	root.addEventListener('pointermove', onPointerMove);
	root.addEventListener('pointerleave', restore);
	window.addEventListener('pointerdown', restore, true);
	window.addEventListener('keydown', restore, true);
	window.addEventListener('click', restore, true);

	return {
		destroy() {
			restore();
			root.removeEventListener('pointermove', onPointerMove);
			root.removeEventListener('pointerleave', restore);
			window.removeEventListener('pointerdown', restore, true);
			window.removeEventListener('keydown', restore, true);
			window.removeEventListener('click', restore, true);
		}
	};
};

function isInternal(link: HTMLAnchorElement): boolean {
	return link.hasAttribute('href') && link.origin === location.origin;
}

function leadsElsewhere(href: string): boolean {
	const url = new URL(href, location.href);
	return url.pathname + url.search !== location.pathname + location.search;
}

/** SvelteKit preloads on hover by reading `href`, which is gone by then. */
function preload(href: string) {
	// Rejects for an address that is not a page of the app, such as a download.
	preloadData(href).catch(() => {});
}
