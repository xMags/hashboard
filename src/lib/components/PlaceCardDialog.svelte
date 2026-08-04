<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { BoardView, ColumnView } from '$lib/types';

	let {
		cardId,
		boards,
		open = $bindable(false)
	}: { cardId: string; boards: BoardView[]; open?: boolean } = $props();

	let chosen = $state<BoardView | null>(null);
	let columns = $state<ColumnView[] | null>(null);
	let busy = $state(false);

	// Back to step one every time the dialog opens.
	$effect(() => {
		if (!open) return;
		chosen = null;
		columns = null;
	});

	async function pickBoard(board: BoardView) {
		chosen = board;
		columns = null;
		const ok = await attempt(async () => {
			columns = await api.get<ColumnView[]>(`/boards/${board.id}/columns`);
		}, 'Could not load the board');
		if (!ok) chosen = null;
	}

	/** Appends at the end of the column — no prevId/nextId. */
	async function place(columnId: string) {
		if (busy) return;
		busy = true;
		const ok = await attempt(
			() => api.post(`/cards/${cardId}/move`, { columnId }),
			'Could not place the card'
		);
		busy = false;
		if (!ok) return;
		open = false;
		await invalidateAll();
	}
</script>

<Dialog bind:open title="Place on a board">
	{#if !chosen}
		{#if boards.length === 0}
			<p class="hint">No boards yet — create one from the overview first.</p>
		{:else}
			<div class="pick">
				{#each boards as board (board.id)}
					<button class="pickrow" data-autofocus onclick={() => pickBoard(board)}>
						<Icon name="board" />
						<span class="nm">{board.name}</span>
						{#if board.visibility === 'public'}
							<Icon name="globe" label="Public" />
						{:else if board.visibility === 'link-read' || board.visibility === 'link-write'}
							<Icon name="link" label="Shared by link" />
						{/if}
						<Icon name="chevron" />
					</button>
				{/each}
			</div>
		{/if}
	{:else}
		<button
			class="btn btn--sm btn--ghost"
			style="align-self:flex-start"
			onclick={() => (chosen = null)}
		>
			← All boards
		</button>
		{#if columns === null}
			<p class="hint">Loading columns…</p>
		{:else if columns.length === 0}
			<p class="hint">{chosen.name} has no columns yet — add one on the board first.</p>
		{:else}
			<div class="pick">
				{#each columns as column (column.id)}
					<button class="pickrow" disabled={busy} onclick={() => place(column.id)}>
						<span class="nm">{column.name}</span>
						<Icon name="chevron" />
					</button>
				{/each}
			</div>
		{/if}
	{/if}
</Dialog>

<style>
	.pick {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.pickrow {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-sm);
		background: var(--surface);
		color: var(--ink);
		font: inherit;
		font-size: var(--text-sm);
		cursor: pointer;
		text-align: left;
	}
	.pickrow:hover {
		background: var(--surface-2);
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.pickrow :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.pickrow .nm {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
