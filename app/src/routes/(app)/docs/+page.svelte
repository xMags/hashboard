<script lang="ts">
	import { onMount } from 'svelte';
	import { goto } from '$app/navigation';
	import { page } from '$app/state';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import DocRow from '$lib/components/DocRow.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { clockTime, compactAge, DAY_PERIODS, dayPeriod, type DayPeriod } from '$lib/format';
	import type { Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type ListedDoc = (typeof data.docs)[number];

	// --- filter by board --------------------------------------------------
	const boards = $derived(data.rail?.boards ?? []);

	/** Boards that hold documents, the fullest first. */
	const filters = $derived(
		boards
			.map((board) => ({
				board,
				count: data.docs.filter((doc) => doc.boardId === board.id).length
			}))
			.filter(({ count }) => count > 0)
			.sort((a, b) => b.count - a.count)
	);

	/** Kept in the address, so Back from a document returns to the same list. */
	const activeFilter = $derived(
		filters.find(({ board }) => board.id === page.url.searchParams.get('board')) ?? null
	);
	const shownDocs = $derived(
		activeFilter ? data.docs.filter((doc) => doc.boardId === activeFilter.board.id) : data.docs
	);

	// --- grouping by day --------------------------------------------------
	// The first render has to match the server's HTML, and the server may be in
	// another time zone. So it starts from the server's grouping and switches to
	// the viewer's own days once the page is live.
	let usesViewerClock = $state(false);
	onMount(() => {
		usesViewerClock = true;
	});

	const groups = $derived(
		DAY_PERIODS.map((period) => ({
			period,
			docs: shownDocs.filter((doc) => periodOf(doc) === period)
		})).filter(({ docs }) => docs.length > 0)
	);

	function periodOf(doc: ListedDoc): DayPeriod {
		return usesViewerClock ? dayPeriod(doc.updatedAt) : doc.period;
	}

	/** Under "Yesterday" the useful part is the time, not the word again. */
	function rowTime(doc: ListedDoc, period: DayPeriod): string {
		return period === 'Yesterday' ? clockTime(doc.updatedAt) : compactAge(doc.updatedAt);
	}

	// --- new document -----------------------------------------------------

	let newOpen = $state(false);
	let title = $state('');
	let visibility = $state<Visibility>('private');
	let busy = $state(false);

	const VIS_OPTIONS: Array<{ value: Visibility; label: string }> = [
		{ value: 'private', label: 'Private' },
		{ value: 'link-read', label: 'Link can view' },
		{ value: 'link-write', label: 'Link can edit' },
		{ value: 'public', label: 'Public' }
	];

	async function create() {
		if (!title.trim() || busy) return;
		busy = true;
		let created: { id: string } | null = null;
		await attempt(async () => {
			created = await api.post<{ id: string }>('/docs', { title: title.trim(), visibility });
		}, 'Could not create the document');
		busy = false;
		if (!created) return;
		newOpen = false;
		title = '';
		await goto(routes.doc((created as { id: string }).id));
	}
</script>

<svelte:head><title>Documents · hashboard</title></svelte:head>

<div class="page page--list">
	<div class="page-hd">
		<h1>Documents</h1>
		<span class="sp"></span>
		<button class="btn btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> New document
		</button>
	</div>

	{#if filters.length}
		<nav class="filters" aria-label="Filter by board">
			<a
				href={routes.docs()}
				aria-current={activeFilter ? undefined : 'true'}
				data-sveltekit-noscroll
				data-sveltekit-replacestate
			>
				All <span class="count">{data.docs.length}</span>
			</a>
			{#each filters as { board, count } (board.id)}
				<a
					href="{routes.docs()}?board={board.id}"
					aria-current={activeFilter?.board.id === board.id ? 'true' : undefined}
					data-sveltekit-noscroll
					data-sveltekit-replacestate
				>
					<BoardMark {board} />
					{board.name} <span class="count">{count}</span>
				</a>
			{/each}
		</nav>
	{/if}

	{#each groups as { period, docs } (period)}
		<section class="period">
			<h2>{period}</h2>
			<div class="panel">
				<div class="rows">
					{#each docs as doc (doc.id)}
						<DocRow
							{doc}
							board={boards.find((board) => board.id === doc.boardId)}
							when={rowTime(doc, period)}
						/>
					{/each}
				</div>
			</div>
		</section>
	{:else}
		<div class="panel">
			<Empty heading="No documents yet">
				Write specs, notes and runbooks in full markdown. Every save is kept in the document's
				history.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="plus" /> New document
					</button>
				{/snippet}
			</Empty>
		</div>
	{/each}
</div>

<Dialog bind:open={newOpen} title="New document" onsubmit={create}>
	<div class="field">
		<label for="doc-title">Title</label>
		<input
			class="input"
			id="doc-title"
			bind:value={title}
			data-autofocus
			placeholder="Rendition contract"
		/>
	</div>
	<div class="field">
		<span id="doc-vis-label">Visibility</span>
		<div
			class="seg"
			style="align-self:flex-start;border-radius:var(--radius-md)"
			role="group"
			aria-labelledby="doc-vis-label"
		>
			{#each VIS_OPTIONS as option (option.value)}
				<button
					aria-pressed={visibility === option.value}
					style="border-radius:var(--radius-sm)"
					onclick={() => (visibility = option.value)}
				>
					{option.label}
				</button>
			{/each}
		</div>
		<span class="hint">
			Private is just you and assignees. You can share it by link or make it public later.
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!title.trim() || busy} onclick={create}>
			Create document
		</button>
	{/snippet}
</Dialog>

<style>
	.page-hd:has(+ .filters) {
		margin-bottom: var(--space-4);
	}

	.filters {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-bottom: var(--space-6);
	}
	.filters a {
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		gap: 7px;
		height: var(--control-h-sm);
		padding: 0 11px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-full);
		font-size: var(--text-sm);
		font-weight: 500;
		color: var(--ink-2);
		text-decoration: none;
		white-space: nowrap;
		transition: background var(--motion-ui) var(--ease);
	}
	.filters a:hover {
		background: var(--surface-2);
	}
	.filters a[aria-current] {
		border-color: transparent;
		background: var(--accent-wash);
		color: var(--accent);
	}
	.filters :global(.boardmark) {
		margin-left: -5px;
	}
	.filters .count {
		font-size: var(--text-xs);
		font-weight: 400;
		color: var(--ink-3);
	}
	.filters a[aria-current] .count {
		color: inherit;
	}

	.period + .period {
		margin-top: var(--space-6);
	}
	.period h2 {
		margin: 0 0 var(--space-2) var(--space-1);
		font: 600 var(--text-sm)/1.3 var(--font-ui);
		color: var(--ink-2);
	}

	/* One swipeable line on a phone, running to both edges of the screen. */
	@media (max-width: 800px) {
		.filters {
			flex-wrap: nowrap;
			margin-inline: calc(-1 * var(--space-4));
			padding-inline: var(--space-4);
			overflow-x: auto;
		}
		.filters a {
			height: 44px;
			padding-inline: 15px;
		}
	}
</style>
