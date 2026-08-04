<script lang="ts">
	import { autofocus, dismissable } from '$lib/actions/dismiss';
	import Icon from '$lib/components/Icon.svelte';
	import type { Snippet } from 'svelte';

	/**
	 * A modal sheet.
	 *
	 * Reuses `.scrim` and `.sheet` from the card overlay so that a "new board"
	 * dialog and an opened card read as the same kind of object — the only
	 * difference is width. On dark, `--elevation` is `none`, so separation comes
	 * from the tonal step, the border and the scrim rather than an invented
	 * shadow.
	 */
	let {
		open = $bindable(false),
		title,
		children,
		footer,
		wide = false,
		onsubmit
	}: {
		open?: boolean;
		title: string;
		children: Snippet;
		footer?: Snippet;
		/**
		 * Widen the sheet for content that cannot be narrowed without being
		 * destroyed — a document comparison carrying tables and code blocks, as
		 * against a name and a description. Default stays `sheet--sm`: a dialog
		 * asking one question should not be the size of a card.
		 */
		wide?: boolean;
		/**
		 * Enter in a single-line field runs this. A dialog whose first field has
		 * focus invites the keystroke, and doing nothing with it is its own small
		 * betrayal. Left undefined on confirmations, deliberately: nothing
		 * destructive should be one stray Enter away.
		 */
		onsubmit?: () => void;
	} = $props();

	function onKeyDown(event: KeyboardEvent) {
		if (event.key !== 'Enter' || !onsubmit) return;
		const target = event.target as HTMLElement | null;
		// A textarea's Enter is a newline, and a button's is its own click.
		if (!target || (target.tagName !== 'INPUT' && target.tagName !== 'SELECT')) return;
		event.preventDefault();
		onsubmit();
	}
</script>

{#if open}
	<div class="scrim scrim--center">
		<div
			class="sheet {wide ? 'sheet--wide' : 'sheet--sm'}"
			role="dialog"
			aria-modal="true"
			aria-label={title}
			tabindex="-1"
			use:dismissable={() => (open = false)}
			use:autofocus
			onkeydown={onKeyDown}
		>
			<div class="sheet-hd">
				<h2>{title}</h2>
				<span class="sp"></span>
				<button class="btn btn--sm btn--ghost" onclick={() => (open = false)}>
					<Icon name="x" label="Close" />
				</button>
			</div>
			<div class="sheet-form">
				{@render children()}
			</div>
			{#if footer}
				<div class="sheet-ft">{@render footer()}</div>
			{/if}
		</div>
	</div>
{/if}

<style>
	/* The card overlay's header sizes its title with `--text-xl` display; a
	   dialog is a smaller object and its title should not out-shout the card
	   sheet it borrows its shell from. */
	.sheet--sm .sheet-hd h2,
	.sheet--wide .sheet-hd h2 {
		font-size: var(--text-lg);
	}

	/* Wide enough for a document with a table in it, and never wider than the
	   window. `sheet--sm` put a 635px-wide comparison into a 388px box, which
	   clipped every table and code block in it — the exact content this app
	   exists to hold. */
	.sheet--wide {
		width: min(1040px, calc(100vw - 2 * var(--space-6)));
		max-height: calc(100vh - 2 * var(--space-6));
		display: flex;
		flex-direction: column;
	}

	/* Scrolling inside a dialog must not scroll whatever is behind it. Without
	   this, a wheel gesture over the compare view kept going into the card
	   sheet underneath and dragged the dialog off the top of the window. */
	.sheet--wide,
	.sheet--sm {
		overscroll-behavior: contain;
	}
</style>
