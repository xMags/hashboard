<script lang="ts">
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { routes } from '$lib/routes';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The link builder travels with the group rather than a path prefix, so a
	// result row never concatenates a URL by hand.
	const groups = $derived([
		{ label: 'Boards', icon: 'board' as const, to: routes.board, hits: data.results.boards },
		{ label: 'Cards', icon: 'inbox' as const, to: routes.card, hits: data.results.cards },
		{ label: 'Documents', icon: 'doc' as const, to: routes.doc, hits: data.results.docs }
	]);
</script>

<svelte:head>
	<title>{data.results.query ? `${data.results.query} — search` : 'Search'} — hashboard</title>
</svelte:head>

<div class="page page--wide">
	<div class="page-hd">
		<div>
			<h1>Search</h1>
			{#if data.results.query}
				<p>
					<span class="tag-mono">{data.results.total}</span>
					{data.results.total === 1 ? 'result' : 'results'} for
					<strong>{data.results.query}</strong>
				</p>
			{:else}
				<p>Titles and bodies, across boards, cards and documents you can see.</p>
			{/if}
		</div>
	</div>

	{#if !data.results.query}
		<div class="panel">
			<Empty heading="What are you looking for?">
				Type in the box above, or press <kbd class="tag-mono">/</kbd> from anywhere. Card bodies are searched
				too, not just titles.
			</Empty>
		</div>
	{:else if data.results.total === 0}
		<div class="panel">
			<Empty heading="Nothing matched">
				No board, card or document contains <strong>{data.results.query}</strong>. Search is
				substring-based and case-insensitive — there is no stemming, so try a shorter word.
			</Empty>
		</div>
	{:else}
		<!-- Boards, cards and documents are independent result sets, so on a wide
		     screen they sit beside each other rather than stacking into a column
		     the reader has to scroll past. -->
		<div class="twoup">
			{#each groups as group (group.label)}
				{#if group.hits.length}
					<section class="sect">
						<div class="secthd">
							<h2>{group.label}</h2>
							<span class="n">{group.hits.length}</span>
						</div>
						<div class="panel">
							<div class="rows">
								{#each group.hits as hit (hit.id)}
									<a class="row" href={group.to(hit.id)}>
										<svg class="ico"><use href="#i-{group.icon}" /></svg>
										<span style="min-width:0;flex:1">
											<span class="nm" style="display:block">{hit.title}</span>
											{#if hit.snippet}<span class="sub">{hit.snippet}</span>{/if}
										</span>
										{#if hit.boardId}
											<span class="data"><Icon name="board" /></span>
										{/if}
									</a>
								{/each}
							</div>
						</div>
					</section>
				{/if}
			{/each}
		</div>
	{/if}
</div>

<style>
	.sect + .sect {
		margin-top: var(--space-6);
	}
	.secthd {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.secthd h2 {
		font: 600 var(--text-lg) / 1 var(--font-display);
		letter-spacing: var(--tracking-display);
	}
	.secthd .n {
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}

	/* Once the groups sit side by side, the stacking margin above is what a
	   second group no longer needs — and it has to be dropped HERE rather than
	   in `.twoup`, because a component-scoped `.sect + .sect` outranks any
	   global rule and would otherwise push the right-hand column down by
	   exactly this much. */
	@media (min-width: 1500px) {
		.sect + .sect {
			margin-top: 0;
		}
	}
</style>
