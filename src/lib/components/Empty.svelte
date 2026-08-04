<script lang="ts">
	import type { Snippet } from 'svelte';

	/**
	 * A whole-page (or whole-panel) empty state.
	 *
	 * This is the one place inside the product where the mark gets display
	 * scale. An empty COLUMN gets a `.dropzone` instead — it is a place to
	 * drop something, not a place for branding — so this component is
	 * deliberately not reusable at that scale.
	 */
	let {
		heading,
		children,
		action
	}: {
		heading: string;
		children?: Snippet;
		action?: Snippet;
	} = $props();
</script>

<div class="empty">
	<div class="mark" aria-hidden="true">#</div>
	<h4>{heading}</h4>
	{#if children}<p>{@render children()}</p>{/if}
	{#if action}{@render action()}{/if}
</div>
