<script lang="ts">
	import { goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { routes } from '$lib/routes';
	import { dismissable } from '$lib/actions/dismiss';
	import { quietLinks } from '$lib/actions/quiet-links';
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Palette from '$lib/components/Palette.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import Skeleton, { type PageWidth, type SkeletonKind } from '$lib/components/Skeleton.svelte';
	import TabBar from '$lib/components/TabBar.svelte';
	import BoardMark from '$lib/components/BoardMark.svelte';
	import { createSearcher, type SearchResults } from '$lib/search-client';
	import { currentTheme, setTheme } from '$lib/theme';
	import { onMount } from 'svelte';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// --- loading skeleton -------------------------------------------------
	/**
	 * While a navigation to another page is in flight, the page being left is
	 * replaced by the shape of the one being opened. Only after a short
	 * delay: most navigations finish well inside it, and a skeleton that
	 * flashes for a frame on every click reads as a glitch, not as speed.
	 */
	const SKELETON_DELAY_MS = 150;
	const SKELETONS: Record<string, SkeletonKind> = {
		'/(app)/boards/[id]': 'board',
		'/(app)/docs/[id]': 'doc',
		'/(app)/cards/[id]': 'card'
	};

	/** List pages that are not the narrow settings width most of them use. */
	const LIST_WIDTHS: Record<string, PageWidth> = {
		'/(app)/overview': 'fill',
		'/(app)/docs': 'list',
		'/(app)/search': 'default',
		'/(app)/boards/[id]/activity': 'default'
	};

	type Pending = { kind: SkeletonKind; width: PageWidth };

	/** The skeleton for a navigation, or null when the page should stay put. */
	function skeletonFor(to: NonNullable<typeof navigating.to>): Pending | null {
		// Same address with a new query (a search, a longer feed): the page
		// itself stays, and the progress bar is enough.
		if (to.url.pathname === page.url.pathname) return null;
		const id = to.route.id;
		if (!id?.startsWith('/(app)/')) return null;
		return { kind: SKELETONS[id] ?? 'list', width: LIST_WIDTHS[id] ?? 'settings' };
	}

	let skeleton = $state<Pending | null>(null);
	$effect(() => {
		const to = navigating.to;
		const next = to ? skeletonFor(to) : null;
		if (!next) {
			skeleton = null;
			return;
		}
		const timer = setTimeout(() => (skeleton = next), SKELETON_DELAY_MS);
		return () => clearTimeout(timer);
	});

	let searchInput = $state<HTMLInputElement | null>(null);
	let identityOpen = $state(false);
	let paletteOpen = $state(false);

	// --- sidebar typeahead ------------------------------------------------
	let searchQuery = $state('');
	let searchResults = $state<SearchResults | null>(null);
	/** -1 = nothing highlighted; Enter then submits the form to /search. */
	let searchSel = $state(-1);
	const topSearcher = createSearcher((r) => {
		searchResults = r;
		searchSel = -1;
	});

	// Same rule the plain input had: seed from ?q= on /search, empty elsewhere.
	$effect(() => {
		searchQuery = page.url.pathname === '/search' ? (page.url.searchParams.get('q') ?? '') : '';
		searchResults = null;
	});

	const HIT_ROUTE = { board: routes.board, card: routes.card, doc: routes.doc } as const;
	const HIT_ICON = { board: 'board', card: 'inbox', doc: 'doc' } as const;
	const searchItems = $derived(
		searchResults
			? [
					...searchResults.boards.slice(0, 3),
					...searchResults.cards.slice(0, 3),
					...searchResults.docs.slice(0, 3)
				]
			: []
	);

	function onSearchKeydown(event: KeyboardEvent) {
		if (!searchResults) return;
		if (event.key === 'ArrowDown') {
			event.preventDefault();
			searchSel = Math.min(searchSel + 1, searchItems.length - 1);
		} else if (event.key === 'ArrowUp') {
			event.preventDefault();
			searchSel = Math.max(searchSel - 1, -1);
		} else if (event.key === 'Enter' && searchSel >= 0 && searchItems[searchSel]) {
			event.preventDefault();
			const hit = searchItems[searchSel];
			searchResults = null;
			searchInput?.blur();
			goto(HIT_ROUTE[hit.type](hit.id));
		} else if (event.key === 'Escape') {
			event.stopPropagation();
			searchResults = null;
		}
	}

	// The <html> attribute is the source of truth (the server wrote it from the
	// cookie). It exists only in the browser, so it is read once on mount; the
	// menu below updates both together after that.
	let theme = $state<'dark' | 'light'>('dark');
	onMount(() => {
		theme = currentTheme();
	});

	function onKeyDown(event: KeyboardEvent) {
		// Anonymous visitors have no palette and no search; both are
		// session-only surfaces, and their endpoints would 401 anyway.
		if (!data.me) return;
		// Ctrl/Cmd+K opens the palette from anywhere, even inside inputs; that
		// is the whole point of a launcher chord.
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			paletteOpen = true;
			return;
		}
		if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		// Do not steal the key from anything the user is typing into, including
		// the document editor, where `/` is just a slash.
		if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
		event.preventDefault();
		// The sidebar is hidden on small screens (the tab bar replaces it), so
		// its input may be off screen; the palette carries search there instead.
		if (
			searchInput &&
			searchInput.offsetParent !== null &&
			!matchMedia('(max-width: 800px)').matches
		) {
			searchInput.focus();
		} else {
			paletteOpen = true;
		}
	}

	function isCurrent(href: string): boolean {
		return page.url.pathname === href;
	}

	// The settings pages share one sidebar entry; it is current on any of them.
	const SETTINGS_PATHS = ['/account', '/labels', '/tokens', '/admin'];
	const inSettings = $derived(SETTINGS_PATHS.includes(page.url.pathname));
</script>

<svelte:window onkeydown={onKeyDown} />

<!-- Theme is cookie-backed and auth-independent; the same control renders in
     the account menu (signed in) and a standalone menu (anonymous share-link
     visitors, who get to pick a theme too). -->
{#snippet themeControls()}
	<div class="menu-label">Theme</div>
	<button
		aria-checked={theme === 'dark'}
		role="menuitemradio"
		onclick={() => setTheme((theme = 'dark'))}
	>
		<Icon name="moon" /> Dark
		{#if theme === 'dark'}<Icon name="check" />{/if}
	</button>
	<button
		aria-checked={theme === 'light'}
		role="menuitemradio"
		onclick={() => setTheme((theme = 'light'))}
	>
		<Icon name="sun" /> Light
		{#if theme === 'light'}<Icon name="check" />{/if}
	</button>
{/snippet}

<!-- The sidebar's account menu. On phones the same items live on the
     Account settings tab (routes/(app)/account). -->
{#snippet accountItems()}
	{@render themeControls()}
	<hr />
	<a href="/api/docs" rel="external"><Icon name="code" /> API reference</a>
	<a href="/llms.txt" rel="external"><Icon name="info" /> llms.txt</a>
	<hr />
	<!-- POST, so a cross-origin link cannot sign the user out. -->
	<form class="signout" method="POST" action="/auth/logout">
		<button type="submit" class="danger"><Icon name="logout" /> Sign out</button>
	</form>
{/snippet}

{#snippet mark()}
	<svg class="wm-mark" viewBox="0 0 24 24" aria-hidden="true">
		<path d="M9 3 7 21M17 3l-2 18M4 8.5h16.5M3.5 15.5H20" stroke="url(#wm-grad)" />
	</svg>
{/snippet}

<!-- The mark's gradient, defined once. It must live in an SVG that is always
     rendered: the mark appears in both the phone top bar and the sidebar, one
     of which is always display:none, and a url(#id) that resolves into a
     hidden subtree paints nothing. -->
<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
	<defs>
		<linearGradient id="wm-grad" x1="0" y1="0" x2="1" y2="1">
			<stop offset="0" style="stop-color: var(--mark-1)" />
			<stop offset=".35" style="stop-color: var(--mark-2)" />
			<stop offset=".7" style="stop-color: var(--mark-3)" />
			<stop offset="1" style="stop-color: var(--mark-5)" />
		</linearGradient>
	</defs>
</svg>

<div class="app" class:app--anon={!data.me} use:quietLinks>
	{#if !data.me}
		<!-- Anonymous share-link visitor: theme still applies (cookie-backed),
		     and the only other affordance is signing in, back to this page. -->
		<header class="topbar">
			<a class="wordmark" href={routes.landing()}
				>{@render mark()}<span class="wm-word">hashboard</span></a
			>
			<span class="sp"></span>
			<Menu bind:open={identityOpen} align="right">
				{#snippet trigger({ toggle })}
					<button class="btn btn--sm btn--ghost btn--icon" onclick={toggle} aria-haspopup="menu">
						<Icon name={theme === 'dark' ? 'moon' : 'sun'} label="Theme" />
					</button>
				{/snippet}
				{@render themeControls()}
			</Menu>
			<a
				class="btn btn--sm"
				href="{routes.login()}?redirectTo={encodeURIComponent(page.url.pathname)}"
			>
				Sign in
			</a>
		</header>
	{:else}
		<!-- Small screens only: the mark and search. The way around is the tab
		     bar at the bottom, which replaces the sidebar there. -->
		<header class="topbar mbar">
			<a class="wordmark" href={routes.overview()}
				>{@render mark()}<span class="wm-word">hashboard</span></a
			>
			<span class="sp"></span>
			<button class="btn btn--ghost btn--icon" onclick={() => (paletteOpen = true)}>
				<Icon name="search" label="Search" />
			</button>
		</header>
	{/if}

	{#if data.me && data.rail}
		<nav class="rail" aria-label="Main">
			<a class="wordmark rail-mark" href={routes.overview()}
				>{@render mark()}<span class="wm-word">hashboard</span></a
			>

			<form
				class="search"
				action="/search"
				method="GET"
				role="search"
				use:dismissable={() => (searchResults = null)}
				onsubmit={() => (searchResults = null)}
			>
				<Icon name="search" />
				<input
					class="input"
					name="q"
					bind:this={searchInput}
					bind:value={searchQuery}
					oninput={() => topSearcher(searchQuery)}
					onkeydown={onSearchKeydown}
					placeholder="Search"
					aria-label="Search"
					autocomplete="off"
				/>
				<kbd>/</kbd>

				{#if searchResults}
					<div class="type-dd" role="listbox" aria-label="Search suggestions">
						{#each searchItems as hit, i (hit.type + hit.id)}
							<button
								type="button"
								role="option"
								aria-selected={i === searchSel}
								onmouseenter={() => (searchSel = i)}
								onclick={() => {
									searchResults = null;
									goto(HIT_ROUTE[hit.type](hit.id));
								}}
							>
								<Icon name={HIT_ICON[hit.type]} />
								<span class="tnm">{hit.title}</span>
								<span class="tkind">{hit.type}</span>
							</button>
						{:else}
							<p class="tempty">Nothing matched.</p>
						{/each}
						{#if searchResults.total > 0}
							<button type="submit" class="tall">See all {searchResults.total} results</button>
						{/if}
					</div>
				{/if}
			</form>

			<a href={routes.overview()} aria-current={isCurrent('/overview') ? 'page' : undefined}>
				<Icon name="home" /> Home
				{#if data.rail.inboxCount}<span class="n" title="Cards in your inbox"
						>{data.rail.inboxCount}</span
					>{/if}
			</a>
			<a href={routes.docs()} aria-current={isCurrent('/docs') ? 'page' : undefined}>
				<Icon name="doc" /> Documents
			</a>

			<span class="rail-label">Boards</span>
			{#each data.rail.boards as board (board.id)}
				<a
					href={routes.board(board.id)}
					aria-current={page.url.pathname === `/boards/${board.id}` ? 'page' : undefined}
				>
					<BoardMark {board} />
					<span class="nm">{board.name}</span>
					{#if board.visibility === 'public'}
						<span class="n">Public</span>
					{:else if board.visibility === 'link-read' || board.visibility === 'link-write'}
						<span class="n">Link</span>
					{/if}
				</a>
			{:else}
				<span class="rail-empty">No boards yet</span>
			{/each}

			<span class="rail-fill"></span>

			<a href={routes.agents()} aria-current={isCurrent('/agents') ? 'page' : undefined}>
				<Icon name="bot" /> Agents
			</a>
			<a href={routes.labels()} aria-current={inSettings ? 'page' : undefined}>
				<Icon name="settings" /> Settings
			</a>

			<div class="rail-me">
				<Menu bind:open={identityOpen} above>
					{#snippet trigger({ toggle })}
						<button class="me" onclick={toggle} aria-haspopup="menu" aria-expanded={identityOpen}>
							<Principal principal={data.me} large />
							<span class="who">
								<span class="nm">{data.me.displayName}</span>
								{#if data.meUsername}<span class="handle">@{data.meUsername}</span>{/if}
							</span>
							<Icon name="more" />
						</button>
					{/snippet}

					{@render accountItems()}
				</Menu>
			</div>
		</nav>

		<TabBar inboxCount={data.rail.inboxCount} settingsCurrent={inSettings} />
	{/if}

	<main aria-busy={skeleton !== null}>
		{#if skeleton}
			<Skeleton kind={skeleton.kind} width={skeleton.width} />
		{:else}
			{@render children()}
		{/if}
	</main>
</div>

{#if data.me}
	<Palette bind:open={paletteOpen} isAdmin={data.isAdmin} />
{/if}

{#if navigating.to}
	<!-- The only global pending indicator: a thin accent bar that appears when
	     a navigation takes long enough to notice. -->
	<div class="navprogress" aria-hidden="true"></div>
{/if}

<style>
	.rail-empty {
		padding: 7px var(--space-2);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}

	/* Pushes Agents, Settings and the account row to the bottom of the rail. */
	.rail-fill {
		flex: 1;
		min-height: var(--space-4);
	}

	.rail-me {
		margin-top: var(--space-2);
		padding-top: var(--space-2);
		border-top: 1px solid var(--line-soft);
		display: flex;
	}
	.rail-me :global(.anchor) {
		display: flex;
		flex: 1;
		min-width: 0;
	}
	.rail-me :global(.menu) {
		left: 0;
		right: 0;
	}
	.me {
		flex: 1;
		min-width: 0;
		display: flex;
		align-items: center;
		gap: var(--space-2);
		height: 40px;
		padding: 0 var(--space-2);
		border: none;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink);
		font: 500 var(--text-base) / 1 var(--font-ui);
		cursor: pointer;
		text-align: left;
		transition: background var(--motion-ui) var(--ease);
	}
	.me:hover,
	.me[aria-expanded='true'] {
		background: var(--surface-2);
	}
	.me .who {
		flex: 1;
		min-width: 0;
		display: flex;
		flex-direction: column;
		gap: 2px;
	}
	.me .nm,
	.me .handle {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.me .handle {
		font: 400 var(--text-xs) / 1.2 var(--font-ui);
		color: var(--ink-3);
	}
	.me :global(svg) {
		width: 16px;
		height: 16px;
		color: var(--ink-3);
	}

	/* The sign-out form is a menu row like any other; without this its wrapper
	   would become a block-level child of the menu's flex column and the button
	   inside would stop stretching to the full row width. */
	.signout {
		display: contents;
	}

	/* Typeahead dropdown, anchored to the search form. Wider than the rail on
	   purpose: result titles need the room, and it floats over the page. */
	.type-dd {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		width: 360px;
		max-width: calc(100vw - 24px);
		z-index: 70;
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--shadow-float);
		padding: var(--space-1);
		display: flex;
		flex-direction: column;
	}
	.type-dd button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 34px;
		padding: 0 var(--space-3);
		border: none;
		border-radius: var(--radius-sm);
		background: none;
		color: var(--ink);
		font: inherit;
		font-size: var(--text-base);
		text-align: left;
		cursor: pointer;
	}
	.type-dd button[aria-selected='true'],
	.type-dd button:hover {
		background: var(--surface-2);
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.type-dd button :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.type-dd .tnm {
		min-width: 0;
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.type-dd .tkind {
		font-size: var(--text-xs);
		color: var(--ink-3);
		text-transform: capitalize;
	}
	.type-dd .tall {
		margin-top: var(--space-1);
		border-top: 1px solid var(--line-soft);
		border-radius: 0 0 var(--radius-sm) var(--radius-sm);
		color: var(--accent);
		justify-content: center;
	}
	.type-dd .tempty {
		padding: var(--space-3);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}

	/* Navigation progress: indeterminate sweep along the top edge. */
	.navprogress {
		position: fixed;
		top: 0;
		left: 0;
		right: 0;
		height: 2px;
		z-index: 100;
		background: linear-gradient(90deg, transparent, var(--accent), transparent);
		background-size: 40% 100%;
		background-repeat: no-repeat;
		animation: navsweep 1s ease-in-out infinite;
	}
	@keyframes navsweep {
		0% {
			background-position: -40% 0;
		}
		100% {
			background-position: 140% 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.navprogress {
			animation: none;
			background: var(--accent);
		}
	}
</style>
