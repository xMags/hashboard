<script lang="ts">
	import type { ResolvedPathname } from '$app/types';
	import { goto } from '$app/navigation';
	import { autofocus, dismissable } from '$lib/actions/dismiss';
	import { api, attempt } from '$lib/api';
	import Icon from '$lib/components/Icon.svelte';
	import SearchHitLine from '$lib/components/SearchHitLine.svelte';
	import type { IconName } from '$lib/icons';
	import { routes } from '$lib/routes';
	import {
		createSearcher,
		hitHref,
		rankedHits,
		type SearchHit,
		type SearchResults
	} from '$lib/search-client';
	import type { BoardView } from '$lib/types';

	/**
	 * The one place to search from, opened by the sidebar's search button, `/`
	 * and Ctrl+K. Before anything is typed it offers what changed last and the
	 * things that can be created.
	 */
	let {
		open = $bindable(false),
		boards,
		recentDocs
	}: {
		open?: boolean;
		boards: BoardView[];
		recentDocs: Array<{ id: string; title: string | null; boardId: string | null }>;
	} = $props();

	type NewKind = 'card' | 'doc' | 'board';
	type ShownHit = Pick<SearchHit, 'type' | 'id' | 'title' | 'boardId'> & Partial<SearchHit>;
	type Item =
		| { kind: 'hit'; hit: ShownHit }
		| { kind: 'page'; icon: IconName; label: string; href: ResolvedPathname }
		| { kind: 'create'; icon: IconName; label: string; creates: NewKind };
	type Section = { title: string; items: Item[] };

	const MIN_QUERY_LENGTH = 2;
	const BEST_SHOWN = 6;
	const HITS_SHOWN = 8;
	const TEXT_HITS_MIN = 3;

	const PAGES: Item[] = [
		{ kind: 'page', icon: 'home', label: 'Home', href: routes.overview() },
		{ kind: 'page', icon: 'doc', label: 'Documents', href: routes.docs() },
		{ kind: 'page', icon: 'bot', label: 'Agents', href: routes.agents() },
		{ kind: 'page', icon: 'settings', label: 'Settings', href: routes.settings() }
	];
	const CREATE_ITEMS: Array<Extract<Item, { kind: 'create' }>> = [
		{ kind: 'create', icon: 'inbox', label: 'New card', creates: 'card' },
		{ kind: 'create', icon: 'doc', label: 'New document', creates: 'doc' },
		{ kind: 'create', icon: 'board', label: 'New board', creates: 'board' }
	];
	const NEW_THINGS = {
		card: { label: 'New card', hint: 'Card title', path: '/cards', field: 'title' },
		doc: { label: 'New document', hint: 'Document title', path: '/docs', field: 'title' },
		board: { label: 'New board', hint: 'Board name', path: '/boards', field: 'name' }
	} as const;

	let query = $state('');
	let results = $state<SearchResults | null>(null);
	let selected = $state(0);
	let creating = $state<NewKind | null>(null);
	let busy = $state(false);

	const searcher = createSearcher((found) => {
		results = found;
		selected = 0;
	});

	const typed = $derived(query.trim());
	const sections = $derived(results ? foundSections(results) : startSections());
	const items = $derived(sections.flatMap((section) => section.items));

	$effect(() => {
		if (open) reset();
	});

	function reset() {
		query = '';
		results = null;
		selected = 0;
		creating = null;
		searcher('');
	}

	function startSections(): Section[] {
		const recent = recentDocs.map((doc): Item => {
			const title = doc.title ?? 'Untitled';
			return { kind: 'hit', hit: { type: 'doc', id: doc.id, title, boardId: doc.boardId } };
		});
		return withItems([
			{ title: 'Recent documents', items: recent },
			{ title: 'Create', items: CREATE_ITEMS }
		]);
	}

	function foundSections(found: SearchResults): Section[] {
		const { inTitle, inText } = rankedHits(found);
		const best = inTitle.slice(0, BEST_SHOWN);
		const textRoom = Math.max(HITS_SHOWN - best.length, TEXT_HITS_MIN);
		const asItem = (hit: SearchHit): Item => ({ kind: 'hit', hit });

		return withItems([
			{ title: 'Best matches', items: best.map(asItem) },
			{ title: 'In the text', items: inText.slice(0, textRoom).map(asItem) },
			{ title: 'Go to', items: [...PAGES, ...CREATE_ITEMS].filter(isNamedBy(found.query)) }
		]);
	}

	function withItems(candidates: Section[]): Section[] {
		return candidates.filter((section) => section.items.length > 0);
	}

	function isNamedBy(text: string) {
		return (item: Item) =>
			item.kind !== 'hit' && item.label.toLowerCase().includes(text.toLowerCase());
	}

	function onInput() {
		if (!creating) searcher(query);
	}

	function onKeydown(event: KeyboardEvent) {
		if (event.key === 'ArrowDown') moveSelection(event, 1);
		else if (event.key === 'ArrowUp') moveSelection(event, -1);
		else if (event.key === 'Enter') onEnter(event);
		else if (event.key === 'Escape' && creating) {
			// One step back; the window itself closes on the next Escape.
			event.stopPropagation();
			reset();
		}
	}

	function moveSelection(event: KeyboardEvent, step: 1 | -1) {
		event.preventDefault();
		if (creating || !items.length) return;
		selected = (selected + step + items.length) % items.length;
		document.getElementById(`search-item-${selected}`)?.scrollIntoView({ block: 'nearest' });
	}

	function onEnter(event: KeyboardEvent) {
		event.preventDefault();
		if (creating) {
			create(creating);
			return;
		}
		// Faster than the results: open the full page rather than whatever was
		// listed for the letters before.
		const isWaiting = typed.length >= MIN_QUERY_LENGTH && results?.query !== typed;
		if (isWaiting) leaveFor(routes.search(typed));
		else if (items[selected]) choose(items[selected]);
	}

	function choose(item: Item) {
		if (item.kind === 'create') startCreating(item.creates);
		else leaveFor(item.kind === 'page' ? item.href : hitHref(item.hit));
	}

	async function leaveFor(href: ResolvedPathname) {
		open = false;
		await goto(href);
	}

	function startCreating(kind: NewKind) {
		reset();
		creating = kind;
		document.getElementById('search-field')?.focus();
	}

	async function create(kind: NewKind) {
		if (!typed || busy) return;
		const { path, field } = NEW_THINGS[kind];
		busy = true;
		let id: string | null = null;
		await attempt(
			async () => {
				id = (await api.post<{ id: string }>(path, { [field]: typed })).id;
			},
			`Could not create the ${kind === 'doc' ? 'document' : kind}`
		);
		busy = false;
		if (!id) return;

		open = false;
		// The sidebar lists boards and recent documents, so it loads again too.
		await goto(hitHref({ type: kind, id }), { invalidateAll: true });
	}
</script>

{#if open}
	<div class="scrim">
		<div
			class="window"
			role="dialog"
			aria-modal="true"
			aria-label="Search"
			use:dismissable={() => (open = false)}
			use:autofocus
		>
			<div class="query">
				{#if creating}
					<span class="creating">{NEW_THINGS[creating].label}</span>
				{:else}
					<Icon name="search" />
				{/if}
				<input
					id="search-field"
					bind:value={query}
					oninput={onInput}
					onkeydown={onKeydown}
					placeholder={creating ? NEW_THINGS[creating].hint : 'Search'}
					aria-label={creating ? NEW_THINGS[creating].hint : 'Search'}
					data-autofocus
					role="combobox"
					aria-expanded={!creating && items.length > 0}
					aria-controls="search-items"
					aria-activedescendant={!creating && items.length ? `search-item-${selected}` : undefined}
					autocomplete="off"
					spellcheck="false"
				/>
				<button class="esc" onclick={() => (open = false)} aria-label="Close"><kbd>esc</kbd></button
				>
			</div>

			{#if creating}
				<div class="actions">
					<button class="btn btn--sm" onclick={reset}>Cancel</button>
					<button
						class="btn btn--sm btn--primary"
						disabled={!typed || busy}
						onclick={() => creating && create(creating)}
					>
						Create
					</button>
				</div>
			{:else}
				<div class="items" id="search-items" role="listbox" aria-label="Results">
					{#each sections as section (section.title)}
						<div role="group" aria-label={section.title}>
							<h3>{section.title}</h3>
							<div class:buttons={section.items === CREATE_ITEMS}>
								{#each section.items as item (item)}
									{@render option(item, items.indexOf(item))}
								{/each}
							</div>
						</div>
					{:else}
						<p class="nothing">Nothing matches "{results?.query}".</p>
					{/each}
				</div>
				{#if results?.total}
					<a class="all" href={routes.search(results.query)} onclick={() => (open = false)}>
						All {results.total}
						{results.total === 1 ? 'result' : 'results'}
					</a>
				{/if}
			{/if}
		</div>
	</div>
{/if}

{#snippet option(item: Item, index: number)}
	<button
		class="item"
		id="search-item-{index}"
		role="option"
		tabindex="-1"
		aria-selected={index === selected}
		onmousemove={() => (selected = index)}
		onclick={() => choose(item)}
	>
		{#if item.kind === 'hit'}
			<SearchHitLine hit={item.hit} query={results?.query} {boards} />
		{:else}
			<Icon name={item.icon} />
			<span class="item-name">{item.label}</span>
		{/if}
	</button>
{/snippet}

<style>
	.window {
		display: flex;
		flex-direction: column;
		width: min(640px, 100%);
		max-height: min(620px, 78vh);
		margin-top: 8vh;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--shadow-float);
		overflow: hidden;
	}

	.query {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-4) var(--space-5);
		border-bottom: 1px solid var(--line);
	}
	.query > :global(svg) {
		flex: 0 0 auto;
		width: 18px;
		height: 18px;
		color: var(--ink-3);
	}
	.query input {
		flex: 1;
		min-width: 0;
		border: none;
		outline: none;
		background: none;
		font: 400 var(--text-md) / 1.4 var(--font-ui);
		color: var(--ink);
	}
	.creating {
		font: 500 var(--text-sm) / 1 var(--font-ui);
		color: var(--accent);
		white-space: nowrap;
	}
	.esc {
		padding: 0;
		border: none;
		background: none;
		cursor: pointer;
	}
	kbd {
		display: block;
		padding: 4px 6px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-xs);
		font: 500 var(--text-2xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}

	.items {
		flex: 1 1 auto;
		min-height: 0;
		overflow-y: auto;
		padding: 0 var(--space-2) var(--space-2);
	}
	h3 {
		padding: var(--space-4) var(--space-3) var(--space-2);
		font: 600 var(--text-xs) / 1 var(--font-ui);
		color: var(--ink-3);
	}
	.item {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		min-height: 38px;
		padding: var(--space-2) var(--space-3);
		border: none;
		border-radius: var(--radius-md);
		background: none;
		font: 400 var(--text-base) / 1.4 var(--font-ui);
		color: var(--ink);
		text-align: left;
		cursor: pointer;
	}
	.item[aria-selected='true'] {
		background: var(--accent-wash);
	}
	.item > :global(svg) {
		flex: 0 0 auto;
		width: 16px;
		height: 16px;
		margin-inline: 2px;
		color: var(--ink-3);
	}
	.item-name {
		font-weight: 500;
	}

	.buttons {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
		padding: 0 var(--space-3) var(--space-2);
	}
	.buttons .item {
		width: auto;
		min-height: var(--control-h);
		padding-block: 0;
		border: 1px solid var(--line-strong);
		gap: var(--space-2);
	}
	.buttons .item[aria-selected='true'] {
		border-color: var(--accent);
	}

	.nothing {
		padding: var(--space-5) var(--space-3) var(--space-3);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.all {
		padding: var(--space-3) var(--space-5);
		border-top: 1px solid var(--line);
		font-size: var(--text-sm);
		color: var(--accent);
		text-decoration: none;
	}
	.all:hover {
		background: var(--surface-2);
	}
	.actions {
		display: flex;
		justify-content: flex-end;
		gap: var(--space-2);
		padding: var(--space-3) var(--space-5);
	}

	@media (max-width: 800px) {
		.window {
			max-height: 84vh;
			margin-top: 0;
		}
		.item,
		.buttons .item {
			min-height: 44px;
		}
	}
</style>
