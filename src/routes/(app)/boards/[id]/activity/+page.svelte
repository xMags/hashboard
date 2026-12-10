<script lang="ts">
	import { routes } from '$lib/routes';
	import Feed from '$lib/components/Feed.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Activity · {data.board.name} · hashboard</title></svelte:head>

<div class="page" style="max-width:760px">
	<div class="page-hd">
		<div>
			<h1>Activity</h1>
			<p>Everything that happened on {data.board.name}, newest first.</p>
		</div>
	</div>

	{#if data.feed.length}
		<div class="panel" style="padding:var(--space-4)">
			<Feed
				items={data.feed}
				principals={data.principals}
				meId={data.me?.id ?? null}
				context="board"
			/>
		</div>
		{#if data.hasMore}
			<!-- A real link: the server rerenders with a larger window, same as the
			     API's ?limit= convention. -->
			<a
				class="btn btn--sm btn--ghost"
				style="margin-top:var(--space-4)"
				href="{routes.boardActivity(data.board.id)}?limit={data.limit + 50}"
			>
				<Icon name="history" /> Show more
			</a>
		{/if}
	{:else}
		<p style="color:var(--ink-3)">Nothing has happened on this board yet.</p>
	{/if}
</div>
