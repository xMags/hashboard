<script lang="ts">
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import SearchHitLine from '$lib/components/SearchHitLine.svelte';
	import { routes } from '$lib/routes';
	import { hitHref, rankedHits } from '$lib/search-client';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const query = $derived(data.results.query);
	const total = $derived(data.results.total);
	const hits = $derived(rankedHits(data.results));
	const shownCount = $derived(hits.inTitle.length + hits.inText.length);
	const sections = $derived(
		[
			{ title: 'Best matches', hits: hits.inTitle },
			{ title: 'In the text', hits: hits.inText }
		].filter((section) => section.hits.length > 0)
	);
</script>

<svelte:head>
	<title>{query ? `${query} · Search` : 'Search'} · hashboard</title>
</svelte:head>

<div class="page page--list">
	<div class="page-hd"><h1>Search</h1></div>

	<form action={routes.search()} role="search">
		<Icon name="search" />
		<!-- svelte-ignore a11y_autofocus -->
		<input
			class="input"
			name="q"
			value={query}
			placeholder="Search"
			aria-label="Search"
			autocomplete="off"
			autofocus={!query}
		/>
	</form>

	{#each sections as section (section.title)}
		<section class="panel">
			<div class="panel-hd"><h2>{section.title}</h2></div>
			<div class="rows">
				{#each section.hits as hit (hit.type + hit.id)}
					<a class="row" href={hitHref(hit)}>
						<SearchHitLine {hit} {query} boards={data.rail?.boards ?? []} />
					</a>
				{/each}
			</div>
		</section>
	{:else}
		{#if query}
			<div class="panel">
				<Empty heading="Nothing matches">
					No board, card or document has every word of <strong>{query}</strong>. Try fewer words.
				</Empty>
			</div>
		{/if}
	{/each}

	{#if total > shownCount}
		<p class="rest">
			The best {shownCount} of {total} results. Add a word to narrow them down.
		</p>
	{/if}
</div>

<style>
	form {
		position: relative;
		margin-bottom: var(--space-5);
	}
	form > :global(svg) {
		position: absolute;
		top: 50%;
		left: 12px;
		width: 16px;
		height: 16px;
		transform: translateY(-50%);
		color: var(--ink-3);
		pointer-events: none;
	}
	form .input {
		width: 100%;
		height: 40px;
		padding-left: 38px;
	}
	.panel + .panel {
		margin-top: var(--space-5);
	}
	.row {
		flex-wrap: nowrap;
	}
	.rest {
		margin-top: var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
</style>
