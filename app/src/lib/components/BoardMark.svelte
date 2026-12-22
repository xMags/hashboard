<script lang="ts">
	import { boardColor, boardIconBody, boardLetter } from '$lib/board-icons';
	import { labelClass } from '$lib/labels';
	import type { BoardView } from '$lib/types';

	/**
	 * The tile beside a board's name: its icon, or its first letter, on a soft
	 * tint of its colour. Decorative, because the name is always next to it.
	 */
	let { board }: { board: Pick<BoardView, 'id' | 'name' | 'icon' | 'color'> } = $props();

	const iconBody = $derived(boardIconBody(board.icon));
</script>

<span class="boardmark {labelClass(boardColor(board))}" aria-hidden="true">
	{#if iconBody}
		<svg viewBox="0 0 24 24" focusable="false">
			<!-- Safe by construction: the markup is a module constant looked up by
			     name (board-icons.ts); an unknown name yields null, never markup. -->
			<!-- eslint-disable-next-line svelte/no-at-html-tags -->
			{@html iconBody}
		</svg>
	{:else}
		{boardLetter(board.name)}
	{/if}
</span>
