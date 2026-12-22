<script lang="ts">
	import Dialog from '$lib/components/Dialog.svelte';
	import type { Snippet } from 'svelte';

	/**
	 * The question before anything that deletes, cuts off access or makes work
	 * disappear. The text says what is lost and whether it can be brought back.
	 */
	let {
		open = $bindable(false),
		title,
		confirmLabel = title,
		onconfirm,
		children
	}: {
		open?: boolean;
		title: string;
		confirmLabel?: string;
		onconfirm: () => void;
		children: Snippet;
	} = $props();

	function confirm() {
		open = false;
		onconfirm();
	}
</script>

<Dialog bind:open {title}>
	<p class="dialog-text">{@render children()}</p>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn--sm btn--danger" onclick={confirm}>{confirmLabel}</button>
	{/snippet}
</Dialog>
