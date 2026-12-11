<script lang="ts">
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import NewBoardDialog from '$lib/components/NewBoardDialog.svelte';
	import { compactAge, isoInstant } from '$lib/format';
	import { boardHue } from '$lib/labels';
	import { routes } from '$lib/routes';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newOpen = $state(false);
	const boards = $derived(data.rail?.boards ?? []);
</script>

<svelte:head><title>Boards · hashboard</title></svelte:head>

<div class="page page--settings">
	<div class="page-hd">
		<div>
			<h1>Boards</h1>
			<p>Each board holds the cards for one project.</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> New board
		</button>
	</div>

	<div class="panel">
		{#if boards.length}
			<div class="rows">
				{#each boards as board (board.id)}
					<a class="row" href={routes.board(board.id)}>
						<span class="dot" style="background:var(--label-{boardHue(board.id)})"></span>
						<span class="info">
							<span class="nm" style="display:block">{board.name}</span>
							{#if board.description}<span class="sub">{board.description}</span>{/if}
						</span>
						{#if board.visibility === 'public'}
							<span class="badge"><Icon name="globe" /> public</span>
						{:else if board.visibility === 'link-read' || board.visibility === 'link-write'}
							<span class="badge"><Icon name="link" /> link</span>
						{/if}
						<time class="data" datetime={isoInstant(board.updatedAt)}>
							{compactAge(board.updatedAt)}
						</time>
					</a>
				{/each}
			</div>
		{:else}
			<Empty heading="No boards yet">
				A board holds the cards for one project. Make one, then add columns and cards to it.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="plus" /> New board
					</button>
				{/snippet}
			</Empty>
		{/if}
	</div>
</div>

<NewBoardDialog bind:open={newOpen} />

<style>
	/* The sidebar's board marker, so a board looks the same in both lists. */
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 2px;
		flex: 0 0 auto;
	}
	/* A board list row stays one line: name and description on the left,
	   badge and age on the right, at every width. */
	.row {
		flex-wrap: nowrap;
	}
	.row .sub {
		display: block;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.row .data {
		margin-left: 0;
	}
</style>
