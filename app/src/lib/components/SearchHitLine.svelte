<script lang="ts">
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { SearchHit } from '$lib/search-client';
	import { highlightParts } from '$lib/search-words';
	import type { BoardView } from '$lib/types';

	/** What one result says; the caller wraps it in a row of its own. */
	let {
		hit,
		query = '',
		boards
	}: {
		hit: Pick<SearchHit, 'type' | 'id' | 'title' | 'boardId'> &
			Partial<Pick<SearchHit, 'snippet' | 'inTitle'>>;
		query?: string;
		boards: readonly BoardView[];
	} = $props();

	const KINDS = { board: 'Board', card: 'Card', doc: 'Document' } as const;
	const ICONS = { board: 'board', card: 'inbox', doc: 'doc' } as const;

	const board = $derived(
		boards.find(({ id }) => id === (hit.type === 'board' ? hit.id : hit.boardId))
	);
	/** The title already says why it matched, unless a word is only in the text. */
	const quote = $derived(hit.inTitle ? null : hit.snippet);
</script>

{#snippet highlighted(text: string)}
	{#each highlightParts(text, query) as part, index (index)}{#if part.isMatch}<mark
				>{part.text}</mark
			>{:else}{part.text}{/if}{/each}
{/snippet}

<span class="mark" title={hit.type === 'board' ? undefined : board?.name}>
	{#if board}<BoardMark {board} />{:else}<Icon name={ICONS[hit.type]} />{/if}
</span>
<span class="text">
	<span class="title">{@render highlighted(hit.title)}</span>
	{#if quote}<span class="quote">{@render highlighted(quote)}</span>{/if}
</span>
<span class="kind">{KINDS[hit.type]}</span>

<style>
	.mark {
		display: grid;
		flex: 0 0 auto;
		place-items: center;
		width: 20px;
		height: 20px;
		color: var(--ink-3);
	}
	.mark > :global(svg) {
		width: 16px;
		height: 16px;
	}
	.text {
		flex: 1;
		min-width: 0;
	}
	.title,
	.quote {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.title {
		font-weight: 500;
		color: var(--ink);
	}
	.quote {
		margin-top: 2px;
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	mark {
		background: none;
		font-weight: 600;
		color: var(--accent);
	}
	.kind {
		flex: 0 0 auto;
		font-size: var(--text-xs);
		color: var(--ink-3);
	}

	/* A phone's line is too short to reach the matched word in the middle. */
	@media (max-width: 800px) {
		.quote {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			white-space: normal;
		}
	}
</style>
