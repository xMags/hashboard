<script lang="ts">
	import { page } from '$app/state';
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import { initials } from '$lib/format';
	import { boardHue } from '$lib/labels';
	import { routes } from '$lib/routes';
	import type { Snippet } from 'svelte';

	/**
	 * The phone navigation: a bottom tab bar that replaces the sidebar under
	 * 800px. It carries everything the sidebar does except search, which stays
	 * in the slim top bar: Home (with the inbox count), the board list (a menu,
	 * as there is no boards page), Documents, Agents, and the account menu,
	 * whose items the shell passes in so the sidebar and this bar share them.
	 */
	let {
		me,
		boards,
		inboxCount,
		settingsCurrent,
		account
	}: {
		me: { displayName: string; kind: 'human' | 'agent' };
		boards: readonly { id: string; name: string }[];
		inboxCount: number;
		/** Whether the current page is one of the settings pages. */
		settingsCurrent: boolean;
		account: Snippet;
	} = $props();

	let boardsOpen = $state(false);
	let accountOpen = $state(false);

	const path = $derived(page.url.pathname);
	const current = (on: boolean) => (on ? 'page' : undefined);
</script>

<nav class="tabbar" aria-label="Main">
	<a class="tab" href={routes.overview()} aria-current={current(path === '/overview')}>
		<span class="ic">
			<Icon name="home" />
			{#if inboxCount}<span class="n" title="Cards in your inbox">{inboxCount}</span>{/if}
		</span>
		Home
	</a>

	<Menu bind:open={boardsOpen} above>
		{#snippet trigger({ toggle })}
			<button
				class="tab"
				onclick={toggle}
				aria-haspopup="menu"
				aria-expanded={boardsOpen}
				aria-current={current(path.startsWith('/boards/'))}
			>
				<span class="ic"><Icon name="board" /></span>
				Boards
			</button>
		{/snippet}
		{#snippet children({ close })}
			{#each boards as board (board.id)}
				<a
					href={routes.board(board.id)}
					onclick={close}
					aria-current={current(path === `/boards/${board.id}`)}
				>
					<span class="dot" style="background:var(--label-{boardHue(board.id)})"></span>
					<span class="nm">{board.name}</span>
				</a>
			{:else}
				<p class="empty">No boards yet</p>
			{/each}
		{/snippet}
	</Menu>

	<a class="tab" href={routes.docs()} aria-current={current(path.startsWith('/docs'))}>
		<span class="ic"><Icon name="doc" /></span>
		Documents
	</a>

	<a class="tab" href={routes.agents()} aria-current={current(path === '/agents')}>
		<span class="ic"><Icon name="bot" /></span>
		Agents
	</a>

	<Menu bind:open={accountOpen} above align="right">
		{#snippet trigger({ toggle })}
			<button
				class="tab"
				onclick={toggle}
				aria-haspopup="menu"
				aria-expanded={accountOpen}
				aria-current={current(settingsCurrent)}
			>
				<span class="ic">
					<span
						class="pr"
						class:pr--agent={me.kind === 'agent'}
						class:pr--human={me.kind === 'human'}>{initials(me.displayName)}</span
					>
				</span>
				Account
			</button>
		{/snippet}
		{#snippet children({ close })}
			<!-- Any choice closes it, the theme included: a phone menu left open
			     over the page is in the way. -->
			<div class="account" role="presentation" onclick={close}>
				{@render account()}
			</div>
		{/snippet}
	</Menu>
</nav>

<style>
	.tabbar {
		display: none;
	}

	@media (max-width: 800px) {
		.tabbar {
			position: fixed;
			left: 0;
			right: 0;
			bottom: 0;
			z-index: 40;
			display: grid;
			grid-template-columns: repeat(5, minmax(0, 1fr));
			padding-bottom: env(safe-area-inset-bottom);
			background: var(--ground);
			border-top: 1px solid var(--line);
		}
	}

	/* Menu wraps its trigger in an inline anchor; here it is a grid cell. */
	.tabbar > :global(.anchor) {
		display: flex;
		min-width: 0;
	}

	.tab {
		flex: 1;
		min-width: 0;
		height: 56px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 4px;
		padding: 0 2px;
		border: none;
		background: none;
		color: var(--ink-2);
		font: 500 11.5px / 1 var(--font-ui);
		text-decoration: none;
		white-space: nowrap;
		cursor: pointer;
		-webkit-tap-highlight-color: transparent;
	}
	.tab[aria-current='page'] {
		color: var(--ink);
	}
	.tab[aria-current='page'] .ic :global(svg) {
		color: var(--accent);
	}

	.ic {
		position: relative;
		display: grid;
		place-items: center;
		width: 22px;
		height: 22px;
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.ic :global(svg) {
		width: 20px;
		height: 20px;
		color: var(--ink-3);
	}
	.ic .pr {
		width: 22px;
		height: 22px;
		font-size: 9.5px;
	}
	.ic .n {
		position: absolute;
		top: -5px;
		left: 13px;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: 8px;
		background: var(--accent-fill);
		color: var(--accent-ink);
		font: 600 10px/16px var(--font-ui);
		text-align: center;
	}

	/* Touch-sized rows in this bar's menus (the desktop menus use 32px). */
	.tabbar :global(.menu a),
	.tabbar :global(.menu button) {
		min-height: 44px;
	}

	/* The board list: the same rows as the sidebar's, inside a menu. */
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 2px;
		flex: 0 0 auto;
	}
	.nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.empty {
		padding: 6px var(--space-2);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.account {
		display: contents;
	}
</style>
