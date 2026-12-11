<script lang="ts">
	import { goto } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import { routes } from '$lib/routes';

	/** Creates a board and opens it. Used by Home and the board list. */
	let { open = $bindable(false) }: { open?: boolean } = $props();

	let name = $state('');
	let description = $state('');
	let busy = $state(false);

	async function create() {
		if (!name.trim() || busy) return;
		busy = true;
		let created: { id: string } | null = null;
		await attempt(async () => {
			created = await api.post<{ id: string }>('/boards', {
				name: name.trim(),
				description: description.trim() || undefined
			});
		}, 'Could not create the board');
		busy = false;
		if (!created) return;
		open = false;
		name = '';
		description = '';
		// `invalidateAll`, because a plain goto re-runs the PAGE's load and not
		// the LAYOUT's, and the rail is layout data. Without it you land on the
		// board you just made while the sidebar still reads "No boards yet".
		await goto(routes.board((created as { id: string }).id), { invalidateAll: true });
	}
</script>

<Dialog bind:open title="New board" onsubmit={create}>
	<div class="field">
		<label for="board-name">Name</label>
		<input
			class="input"
			id="board-name"
			bind:value={name}
			data-autofocus
			placeholder="hashboard v1"
		/>
	</div>
	<div class="field">
		<label for="board-desc">Description</label>
		<input
			class="input"
			id="board-desc"
			bind:value={description}
			placeholder="What has to be true before this ships"
		/>
		<span class="hint">Optional. Shown on the board card and in the markdown rendition.</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!name.trim() || busy} onclick={create}>
			Create board
		</button>
	{/snippet}
</Dialog>
