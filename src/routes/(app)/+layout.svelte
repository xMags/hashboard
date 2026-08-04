<script lang="ts">
	import { goto } from '$app/navigation';
	import { navigating, page } from '$app/state';
	import { routes, type Crumb } from '$lib/routes';
	import { dismissable } from '$lib/actions/dismiss';
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Palette from '$lib/components/Palette.svelte';
	import { initials } from '$lib/format';
	import { boardHue } from '$lib/labels';
	import { createSearcher, type SearchResults } from '$lib/search-client';
	import { currentAccent, currentTheme, setAccent, setTheme, type Accent } from '$lib/theme';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	// Crumbs come from each page's own load rather than from a store or a
	// context: the topbar's contents are then a plain function of the route
	// data, visible in the page that owns them and type-checked with it.
	const crumbs = $derived((page.data.crumbs ?? []) as Crumb[]);

	let searchInput = $state<HTMLInputElement | null>(null);
	let identityOpen = $state(false);
	let paletteOpen = $state(false);
	let railOpen = $state(false);

	// The drawer never survives a navigation — you opened it to go somewhere.
	$effect(() => {
		void page.url.pathname;
		railOpen = false;
	});

	// --- topbar typeahead -------------------------------------------------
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

	// Read on demand rather than into state: the attributes are the source of
	// truth (the server wrote them), and mirroring them into a store is a
	// second copy to keep in sync.
	let theme = $state<'dark' | 'light'>('dark');
	let accent = $state<Accent>('per-theme');
	$effect(() => {
		theme = currentTheme();
		accent = currentAccent();
	});

	function onKeyDown(event: KeyboardEvent) {
		// Anonymous visitors have no palette and no search — both are
		// session-only surfaces, and their endpoints would 401 anyway.
		if (!data.me) return;
		// Ctrl/Cmd+K opens the palette from anywhere, even inside inputs — that
		// is the whole point of a launcher chord.
		if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			paletteOpen = true;
			return;
		}
		if (event.key !== '/' || event.metaKey || event.ctrlKey || event.altKey) return;
		const target = event.target as HTMLElement | null;
		// Do not steal the key from anything the user is typing into — including
		// the document editor, where `/` is just a slash.
		if (target?.matches('input, textarea, select, [contenteditable="true"]')) return;
		event.preventDefault();
		searchInput?.focus();
	}

	function isCurrent(href: string): boolean {
		return page.url.pathname === href;
	}
</script>

<svelte:window onkeydown={onKeyDown} />

<!-- Theme/accent are cookie-backed and auth-independent; the same controls
     render in the identity menu (signed in) and a standalone menu (anonymous
     share-link visitors — they get to pick a theme too). -->
{#snippet themeControls()}
	<div class="menu-label">Theme</div>
	<button
		aria-checked={theme === 'dark'}
		role="menuitemradio"
		onclick={() => setTheme((theme = 'dark'))}
	>
		<Icon name="moon" /> Dark
	</button>
	<button
		aria-checked={theme === 'light'}
		role="menuitemradio"
		onclick={() => setTheme((theme = 'light'))}
	>
		<Icon name="sun" /> Light
	</button>

	<div class="menu-label">Accent</div>
	{#each [{ v: 'per-theme', l: 'Per-theme' }, { v: 'violet', l: 'Violet' }, { v: 'cyan', l: 'Cyan' }] as option (option.v)}
		<button
			role="menuitemradio"
			aria-checked={accent === option.v}
			onclick={() => setAccent((accent = option.v as Accent))}
		>
			{option.l}
		</button>
	{/each}
{/snippet}

<div class="app" class:app--anon={!data.me}>
	<header class="topbar">
		{#if data.me}
			<button
				class="btn btn--sm btn--ghost railtoggle"
				onclick={() => (railOpen = !railOpen)}
				aria-expanded={railOpen}
				aria-controls="rail"
			>
				<Icon name="menu" label="Menu" />
			</button>
		{/if}

		<a
			class="wordmark"
			aria-label="hashboard"
			href={data.me ? routes.overview() : routes.landing()}
		>
			<span class="wm-hash" aria-hidden="true">#</span><span class="wm-word">Board</span>
		</a>

		<nav class="crumbs" aria-label="Breadcrumb">
			{#each crumbs as crumb, i (i)}
				{#if i > 0}<span class="sep">/</span>{/if}
				{#if crumb.href && i < crumbs.length - 1}
					<a href={crumb.href}>{crumb.label}</a>
				{:else}
					<b>{crumb.label}</b>
				{/if}
			{/each}
		</nav>

		<span class="sp"></span>

		{#if !data.me}
			<!-- Anonymous share-link visitor: theme still applies (cookie-backed),
			     and the only other affordance is signing in, back to this page. -->
			<div class="anonbar">
				<Menu bind:open={identityOpen} align="right">
					{#snippet trigger({ toggle })}
						<button
							class="btn btn--sm btn--ghost"
							onclick={toggle}
							aria-label="Theme"
							aria-haspopup="menu"
						>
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
			</div>
		{:else}
			<form
				class="search"
				style="position:relative"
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
					placeholder="Search cards, docs, boards"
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
							<button type="submit" class="tall">
								See all {searchResults.total} results
							</button>
						{/if}
					</div>
				{/if}
			</form>

			<!-- Small screens trade the search box for the palette. -->
			<button class="btn btn--sm btn--ghost searchbtn" onclick={() => (paletteOpen = true)}>
				<Icon name="search" label="Search" />
			</button>

			<Menu bind:open={identityOpen} align="right">
				{#snippet trigger({ toggle })}
					<button
						class="pr pr--human pr--id pr--lg identity"
						class:pr--agent={data.me.kind === 'agent'}
						class:pr--human={data.me.kind === 'human'}
						onclick={toggle}
						title={data.me.displayName}
						aria-label="Account menu"
						aria-haspopup="menu"
					>
						{initials(data.me.displayName)}
					</button>
				{/snippet}

				<div class="menu-label">{data.me.displayName}</div>

				{@render themeControls()}

				<hr />
				<a href={routes.tokens()}><Icon name="key" /> API tokens</a>
				<!-- POST, so a cross-origin link cannot sign the user out. -->
				<form class="signout" method="POST" action="/auth/logout">
					<button type="submit"><Icon name="logout" /> Sign out</button>
				</form>
			</Menu>
		{/if}
	</header>

	{#if railOpen}
		<!-- Behind the drawer, above the page; closes on any outside tap. -->
		<div class="railscrim" onpointerdown={() => (railOpen = false)} aria-hidden="true"></div>
	{/if}

	{#if data.rail}
		<nav class="rail" class:rail--open={railOpen} id="rail" aria-label="Main">
			<!-- Labelled "Inbox" and pointing at the overview, exactly as the design
		     has it: the inbox is a section of that page, not a page of its own. -->
			<a href={routes.overview()} aria-current={isCurrent('/overview') ? 'page' : undefined}>
				<Icon name="inbox" /> Inbox
				{#if data.rail.inboxCount}<span class="n">{data.rail.inboxCount}</span>{/if}
			</a>
			<a href={routes.docs()} aria-current={isCurrent('/docs') ? 'page' : undefined}>
				<Icon name="doc" /> Documents
				{#if data.rail.docCount}<span class="n">{data.rail.docCount}</span>{/if}
			</a>

			<span class="rail-label">Boards</span>
			{#each data.rail.boards as board (board.id)}
				<a
					href={routes.board(board.id)}
					aria-current={page.url.pathname === `/boards/${board.id}` ? 'page' : undefined}
				>
					<span class="dot" style="background:var(--label-{boardHue(board.id)})"></span>
					{board.name}
					{#if board.visibility === 'public'}
						<span style="margin-left:auto;opacity:.6;display:flex">
							<Icon name="globe" size={12} label="Public" />
						</span>
					{:else if board.visibility === 'link-read' || board.visibility === 'link-write'}
						<span style="margin-left:auto;opacity:.6;display:flex">
							<Icon name="link" size={12} label="Shared by link" />
						</span>
					{/if}
				</a>
			{:else}
				<span class="rail-empty">No boards yet</span>
			{/each}

			<span class="rail-label">Instance</span>
			<a href={routes.agents()} aria-current={isCurrent('/agents') ? 'page' : undefined}>
				<Icon name="bot" /> Agents
				{#if data.rail.agentCount}<span class="n">{data.rail.agentCount}</span>{/if}
			</a>
			<a href={routes.tokens()} aria-current={isCurrent('/tokens') ? 'page' : undefined}>
				<Icon name="key" /> API tokens
			</a>
			<a href={routes.labels()} aria-current={isCurrent('/labels') ? 'page' : undefined}>
				<Icon name="tag" /> Labels
			</a>
			{#if data.isAdmin}
				<a href={routes.admin()} aria-current={isCurrent('/admin') ? 'page' : undefined}>
					<Icon name="shield" /> Admin
				</a>
			{/if}

			<!-- The agent-facing surfaces, findable from the app instead of only from
		     the README. rel="external": endpoints, not pages. -->
			<span class="rail-label">For agents</span>
			<a href="/api/docs" rel="external">
				<Icon name="globe" /> API reference
			</a>
			<a href="/llms.txt" rel="external">
				<Icon name="info" /> llms.txt
			</a>
		</nav>
	{/if}

	<main>
		{@render children()}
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
	/* The identity avatar is a real button; `.pr` supplies everything visual,
	   so this only undoes the UA button chrome it does not cover. */
	.identity {
		padding: 0;
		cursor: pointer;
	}

	/* The topbar's height is pinned by --topbar-h (see app.css), so these
	   controls just center inside it like the signed-in chrome does. */
	.anonbar {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}

	.rail-empty {
		padding: 7px var(--space-2);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}

	/* The sign-out form is a menu row like any other; without this its wrapper
	   would become a block-level child of the menu's flex column and the button
	   inside would stop stretching to the full row width. */
	.signout {
		display: contents;
	}

	/* Typeahead dropdown, anchored to the search form. */
	.type-dd {
		position: absolute;
		top: calc(100% + 4px);
		left: 0;
		right: 0;
		z-index: 70;
		background: var(--raised, var(--surface));
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
		box-shadow: var(--elevation, none);
		padding: var(--space-1);
		display: flex;
		flex-direction: column;
	}
	.type-dd button {
		display: flex;
		align-items: center;
		gap: var(--space-2);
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
	.type-dd button[aria-selected='true'],
	.type-dd button:hover {
		background: var(--accent-wash);
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.type-dd button :global(svg) {
		width: 14px;
		height: 14px;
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
		font: 400 var(--text-2xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}
	.type-dd .tall {
		border-top: 1px solid var(--line-soft);
		border-radius: 0 0 var(--radius-sm) var(--radius-sm);
		/* --accent, NOT --accent-ink: accent-ink is the ink for ON-accent
		   surfaces (near-white) and vanishes against the panel. */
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
