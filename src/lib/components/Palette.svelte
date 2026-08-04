<script lang="ts">
	import { goto } from '$app/navigation';
	import { routes } from '$lib/routes';
	import type { ResolvedPathname } from '$app/types';
	import { api, attempt } from '$lib/api';
	import Icon from '$lib/components/Icon.svelte';
	import { autofocus, dismissable } from '$lib/actions/dismiss';
	import type { IconName } from '$lib/icons';
	import { createSearcher, type SearchHit, type SearchResults } from '$lib/search-client';

	let { open = $bindable(false), isAdmin = false }: { open?: boolean; isAdmin?: boolean } =
		$props();

	type CreateMode = 'card' | 'doc' | 'board';
	type Item =
		| { kind: 'hit'; icon: IconName; label: string; sub: string | null; hit: SearchHit }
		| { kind: 'nav'; icon: IconName; label: string; href: ResolvedPathname }
		| { kind: 'action'; icon: IconName; label: string; mode: CreateMode };

	let query = $state('');
	let results = $state<SearchResults | null>(null);
	let selected = $state(0);
	let mode = $state<'search' | CreateMode>('search');
	let busy = $state(false);

	const searcher = createSearcher((r) => (results = r));

	const NAV: Array<{ icon: IconName; label: string; href: () => ResolvedPathname }> = [
		{ icon: 'inbox', label: 'Overview', href: routes.overview },
		{ icon: 'doc', label: 'Documents', href: routes.docs },
		{ icon: 'tag', label: 'Labels', href: routes.labels },
		{ icon: 'key', label: 'API tokens', href: routes.tokens },
		{ icon: 'bot', label: 'Agents', href: routes.agents }
	];
	const ACTIONS: Array<{ icon: IconName; label: string; mode: CreateMode }> = [
		{ icon: 'plus', label: 'New card', mode: 'card' },
		{ icon: 'doc', label: 'New document', mode: 'doc' },
		{ icon: 'board', label: 'New board', mode: 'board' }
	];
	const PER_GROUP = 5;

	const HIT_ICON = { board: 'board', card: 'inbox', doc: 'doc' } as const;
	const HIT_ROUTE = { board: routes.board, card: routes.card, doc: routes.doc } as const;

	const items: Item[] = $derived.by(() => {
		if (mode !== 'search') return [];
		const q = query.trim().toLowerCase();
		const out: Item[] = [];
		if (results) {
			for (const hit of [
				...results.boards.slice(0, PER_GROUP),
				...results.cards.slice(0, PER_GROUP),
				...results.docs.slice(0, PER_GROUP)
			]) {
				out.push({
					kind: 'hit',
					icon: HIT_ICON[hit.type],
					label: hit.title,
					sub: hit.snippet,
					hit
				});
			}
		}
		const nav = [
			...NAV,
			...(isAdmin ? [{ icon: 'shield' as IconName, label: 'Admin', href: routes.admin }] : [])
		];
		for (const target of nav) {
			if (!q || target.label.toLowerCase().includes(q)) {
				out.push({ kind: 'nav', icon: target.icon, label: target.label, href: target.href() });
			}
		}
		for (const action of ACTIONS) {
			if (!q || action.label.toLowerCase().includes(q)) {
				out.push({ kind: 'action', icon: action.icon, label: action.label, mode: action.mode });
			}
		}
		return out;
	});

	// Everything resets when the palette opens — it is a launcher, not a page.
	$effect(() => {
		if (!open) return;
		query = '';
		results = null;
		selected = 0;
		mode = 'search';
	});

	function close() {
		open = false;
	}

	function onInput() {
		selected = 0;
		if (mode === 'search') searcher(query);
	}

	async function activate(item: Item) {
		if (item.kind === 'hit') {
			close();
			await goto(HIT_ROUTE[item.hit.type](item.hit.id));
		} else if (item.kind === 'nav') {
			close();
			await goto(item.href);
		} else {
			mode = item.mode;
			query = '';
			results = null;
		}
	}

	async function create() {
		const title = query.trim();
		if (!title || busy || mode === 'search') return;
		const kind = mode;
		busy = true;
		let createdId: string | null = null;
		await attempt(async () => {
			if (kind === 'card') {
				createdId = (await api.post<{ id: string }>('/cards', { title })).id;
			} else if (kind === 'doc') {
				createdId = (await api.post<{ id: string }>('/docs', { title })).id;
			} else {
				createdId = (await api.post<{ id: string }>('/boards', { name: title })).id;
			}
		}, `Could not create the ${kind}`);
		busy = false;
		if (!createdId) return;
		const id = createdId as string;
		close();
		await goto(
			kind === 'card' ? routes.card(id) : kind === 'doc' ? routes.doc(id) : routes.board(id)
		);
	}

	function onKeydown(e: KeyboardEvent) {
		if (e.key === 'ArrowDown') {
			e.preventDefault();
			if (items.length) selected = (selected + 1) % items.length;
		} else if (e.key === 'ArrowUp') {
			e.preventDefault();
			if (items.length) selected = (selected - 1 + items.length) % items.length;
		} else if (e.key === 'Enter') {
			e.preventDefault();
			if (mode !== 'search') create();
			else if (items[selected]) activate(items[selected]);
		} else if (e.key === 'Escape' && mode !== 'search') {
			// One level back, not closed — dismissable handles the outer Escape.
			e.stopPropagation();
			mode = 'search';
			query = '';
			results = null;
		}
	}

	const placeholder = $derived(
		mode === 'search'
			? 'Search, jump, or create…'
			: mode === 'card'
				? 'Card title — Enter to create (lands in your inbox)'
				: mode === 'doc'
					? 'Document title — Enter to create'
					: 'Board name — Enter to create'
	);
</script>

{#if open}
	<div class="scrim">
		<div
			class="palette"
			role="dialog"
			aria-modal="true"
			aria-label="Command palette"
			use:dismissable={close}
			use:autofocus
		>
			<div class="phd">
				{#if mode !== 'search'}
					<span class="pmode"
						>{mode === 'card' ? 'New card' : mode === 'doc' ? 'New document' : 'New board'}</span
					>
				{:else}
					<Icon name="search" />
				{/if}
				<input
					bind:value={query}
					oninput={onInput}
					onkeydown={onKeydown}
					{placeholder}
					data-autofocus
					aria-label={placeholder}
					role="combobox"
					aria-expanded={items.length > 0}
					aria-controls="palette-list"
					aria-activedescendant={items.length ? `palette-item-${selected}` : undefined}
					autocomplete="off"
					spellcheck="false"
				/>
				<kbd>esc</kbd>
			</div>

			{#if mode === 'search' && items.length}
				<div class="plist" id="palette-list" role="listbox">
					{#each items as item, i (item.kind + item.label + i)}
						<button
							class="pitem"
							id="palette-item-{i}"
							role="option"
							aria-selected={i === selected}
							onmouseenter={() => (selected = i)}
							onclick={() => activate(item)}
						>
							<Icon name={item.icon} />
							<span class="plabel">{item.label}</span>
							{#if item.kind === 'hit' && item.sub}
								<span class="psub">{item.sub}</span>
							{:else if item.kind === 'action'}
								<span class="psub">action</span>
							{:else if item.kind === 'nav'}
								<span class="psub">go to</span>
							{/if}
						</button>
					{/each}
				</div>
			{:else if mode === 'search' && query.trim().length >= 2 && results?.total === 0}
				<p class="pempty">Nothing matched.</p>
			{/if}
		</div>
	</div>
{/if}

<style>
	.palette {
		margin-top: 12vh;
		width: min(560px, 92vw);
		background: var(--raised, var(--surface));
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		box-shadow: var(--elevation, none);
		overflow: hidden;
	}
	.phd {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-3) var(--space-4);
		border-bottom: 1px solid var(--line-soft);
	}
	/* Icon.svelte emits an unsized svg; these containers must size it. */
	.phd :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.pitem :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.phd input {
		flex: 1;
		background: none;
		border: none;
		outline: none;
		color: var(--ink);
		font: 400 var(--text-base) / 1.4 var(--font-ui);
	}
	.phd kbd {
		font: 400 var(--text-2xs) / 1 var(--font-mono);
		color: var(--ink-3);
		border: 1px solid var(--line);
		border-radius: var(--radius-xs);
		padding: 3px 5px;
	}
	.pmode {
		font: 500 var(--text-xs) / 1 var(--font-mono);
		color: var(--accent);
		white-space: nowrap;
	}
	.plist {
		max-height: 46vh;
		overflow-y: auto;
		padding: var(--space-2);
	}
	.pitem {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		width: 100%;
		padding: var(--space-2) var(--space-3);
		border: none;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-sm);
		text-align: left;
		cursor: pointer;
	}
	.pitem[aria-selected='true'] {
		background: var(--accent-wash);
	}
	.plabel {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.psub {
		margin-left: auto;
		min-width: 0;
		max-width: 45%;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-size: var(--text-xs);
		color: var(--ink-3);
	}
	.pempty {
		padding: var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
</style>
