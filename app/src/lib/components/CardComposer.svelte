<script lang="ts">
	import { dismissable } from '$lib/actions/dismiss';

	/** The small form that adds a card to a column, by title only. */
	let { onadd, oncancel }: { onadd: (title: string) => void; oncancel: () => void } = $props();

	let title = $state('');

	function submit() {
		if (title.trim()) onadd(title.trim());
	}
</script>

<div class="cardform" use:dismissable={oncancel}>
	<!-- svelte-ignore a11y_autofocus -->
	<input
		class="input"
		bind:value={title}
		autofocus
		placeholder="Card title"
		aria-label="Card title"
		onkeydown={(e) => {
			if (e.key === 'Enter') submit();
			if (e.key === 'Escape') oncancel();
		}}
	/>
	<div class="row-h">
		<button class="btn btn--sm btn--primary" onclick={submit}>Add</button>
		<button class="btn btn--sm btn--ghost" onclick={oncancel}>Cancel</button>
	</div>
</div>

<style>
	.cardform {
		flex: 0 0 auto;
		padding-block: var(--space-1);
	}
	.row-h {
		margin-top: var(--space-2);
	}
</style>
