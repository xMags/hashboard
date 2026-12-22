<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import { currentTheme, setTheme, type Theme } from '$lib/theme';
	import type { PrincipalView } from '$lib/types';
	import { onMount } from 'svelte';
	import SettingsSection from './SettingsSection.svelte';

	/** Phones only: the sidebar's account menu, which has no room there. */
	let { me, username }: { me: PrincipalView; username: string | null } = $props();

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

<SettingsSection id="account" title="Account" phoneOnly>
	<div class="panel">
		<div class="rows">
			<div class="row">
				<Principal principal={me} large />
				<span class="nm">{me.displayName}</span>
				{#if username}<span class="sub">@{username}</span>{/if}
			</div>
			<div class="row">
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
	<form method="POST" action="/auth/logout">
		<button type="submit" class="btn btn--danger-ghost"><Icon name="logout" /> Sign out</button>
	</form>
</SettingsSection>

<style>
	.seg {
		margin-left: auto;
	}
	.seg button {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-height: 36px;
	}
	.seg :global(svg) {
		width: 14px;
		height: 14px;
	}
	a.row {
		color: var(--ink);
	}
	form {
		margin-top: var(--space-3);
	}
	form :global(svg) {
		width: 16px;
		height: 16px;
	}
</style>
