<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import { BOARD_ICON_NAMES, boardColor, type BoardIcon } from '$lib/board-icons';
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import { LABEL_COLORS, type LabelColor } from '$lib/labels';
	import type { BoardView } from '$lib/types';

	/** Picks the icon and colour a board shows in lists. */
	let { board, open = $bindable(false) }: { board: BoardView; open?: boolean } = $props();

	// Null is the first choice in the grid: the board's own letter.
	const ICON_CHOICES: Array<BoardIcon | null> = [null, ...BOARD_ICON_NAMES];

	// Writable deriveds that depend on `open`, so a cancelled choice is
	// forgotten the next time the dialog opens.
	let icon = $derived<BoardIcon | null>(open ? board.icon : null);
	let color = $derived<LabelColor>(open ? boardColor(board) : 'slate');
	let isSaving = $state(false);

	async function save() {
		if (isSaving) return;

		isSaving = true;
		const isSaved = await attempt(
			() => api.patch(`/boards/${board.id}`, { icon, color }),
			'Could not change the icon'
		);
		isSaving = false;
		if (!isSaved) return;

		open = false;
		await invalidateAll();
	}
</script>

<Dialog bind:open title="Icon and colour">
	<div class="colors" role="group" aria-label="Colour">
		{#each LABEL_COLORS as option (option)}
			<button
				class="color l-{option}"
				title={option}
				aria-label={option}
				aria-pressed={color === option}
				onclick={() => (color = option)}
			></button>
		{/each}
	</div>
	<div class="icons" role="group" aria-label="Icon">
		{#each ICON_CHOICES as option (option)}
			<button
				class="icon"
				title={option ?? 'First letter'}
				aria-label={option ?? 'First letter'}
				aria-pressed={icon === option}
				onclick={() => (icon = option)}
			>
				<BoardMark board={{ ...board, icon: option, color }} />
			</button>
		{/each}
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (open = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={isSaving} onclick={save}>Save</button>
	{/snippet}
</Dialog>

<style>
	.colors,
	.icons {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(var(--cell), 1fr));
		gap: var(--space-1);
		--cell: 40px;
	}
	.color,
	.icon {
		display: grid;
		place-items: center;
		height: var(--cell);
		padding: 0;
		border: none;
		border-radius: var(--radius-sm);
		background: transparent;
		cursor: pointer;
		transition: background var(--motion-ui) var(--ease);
	}
	.color::before {
		content: '';
		width: 20px;
		height: 20px;
		border-radius: 50%;
		background: var(--label-c);
	}
	.color:hover,
	.icon:hover {
		background: var(--surface-2);
	}
	.color[aria-pressed='true'],
	.icon[aria-pressed='true'] {
		background: var(--accent-wash);
		box-shadow: inset 0 0 0 1.5px var(--accent);
	}
	@media (pointer: coarse) {
		.colors,
		.icons {
			--cell: 44px;
		}
	}
</style>
