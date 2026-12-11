<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import SettingsTabs from '$lib/components/SettingsTabs.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import { currentTheme, setTheme, type Theme } from '$lib/theme';
	import { onMount } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// The <html> attribute is the source of truth; it exists only in the browser.
	let theme = $state<Theme>('dark');
	onMount(() => {
		theme = currentTheme();
	});

	function choose(next: Theme) {
		theme = next;
		setTheme(next);
	}
</script>

<svelte:head><title>Account · hashboard</title></svelte:head>

<!-- On phones the sidebar's account menu has no home, so its items live here,
     as the first settings tab. Desktop keeps the menu and never shows the tab. -->
<div class="page page--settings">
	<div class="page-hd"><h1>Settings</h1></div>
	<SettingsTabs />

	<div class="panel">
		<div class="rows">
			<div class="row" style="cursor:default">
				{#if data.me}<Principal principal={data.me} large />{/if}
				<span class="nm">{data.me?.displayName}</span>
				{#if data.meUsername}<span class="handle">@{data.meUsername}</span>{/if}
			</div>
			<div class="row" style="cursor:default">
				<span class="nm">Theme</span>
				<span class="seg" role="group" aria-label="Theme">
					<button aria-pressed={theme === 'dark'} onclick={() => choose('dark')}>
						<Icon name="moon" /> Dark
					</button>
					<button aria-pressed={theme === 'light'} onclick={() => choose('light')}>
						<Icon name="sun" /> Light
					</button>
				</span>
			</div>
			<a class="row" href="/api/docs" rel="external"><Icon name="code" /> API reference</a>
			<a class="row" href="/llms.txt" rel="external"><Icon name="info" /> llms.txt</a>
		</div>
	</div>

	<!-- POST, so a cross-origin link cannot sign the user out. -->
	<form class="signout" method="POST" action="/auth/logout">
		<button type="submit" class="btn btn--danger-ghost"><Icon name="logout" /> Sign out</button>
	</form>
</div>

<style>
	.handle {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.seg {
		margin-left: auto;
	}
	.seg button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
	}
	/* Icon.svelte emits an unsized svg; these containers must size it. */
	.seg :global(svg) {
		width: 14px;
		height: 14px;
	}
	a.row {
		color: var(--ink);
	}
	a.row :global(svg) {
		width: 16px;
		height: 16px;
		color: var(--ink-3);
	}
	.signout {
		margin-top: var(--space-4);
	}
	.signout :global(svg) {
		width: 16px;
		height: 16px;
	}
</style>
