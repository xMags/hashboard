<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import type { Visibility } from '$lib/types';

	/**
	 * The sharing control: one place that knows the four modes, their icons and
	 * their consequences, used identically on cards, documents and boards.
	 *
	 * The canonical URL IS the share link (ids are unguessable), so "Copy link"
	 * copies exactly the address bar — it exists because handing someone access
	 * is the whole point of the link modes, not because the URL is secret.
	 */
	let {
		visibility,
		canAdminister,
		onchange,
		resourcePath
	}: {
		visibility: Visibility;
		/** Mode changes are creator-household only; others see a read-only badge. */
		canAdminister: boolean;
		onchange: (visibility: Visibility) => void;
		/** Canonical path (`/cards/<id>`) — the share link Copy link copies. */
		resourcePath: string;
	} = $props();

	const OPTIONS: Array<{
		value: Visibility;
		icon: 'lock' | 'link' | 'globe';
		label: string;
		hint: string;
	}> = [
		{ value: 'private', icon: 'lock', label: 'Private', hint: 'Only you and assignees' },
		{
			value: 'link-read',
			icon: 'link',
			label: 'Link — view',
			hint: 'Anyone with the link can view'
		},
		{
			value: 'link-write',
			icon: 'link',
			label: 'Link — edit',
			hint: 'Anyone with the link can edit'
		},
		{
			value: 'public',
			icon: 'globe',
			label: 'Public',
			hint: 'Listed for everyone on this instance; read-only unless assigned'
		}
	];

	const current = $derived(OPTIONS.find((o) => o.value === visibility) ?? OPTIONS[0]);

	let pickerOpen = $state(false);
	let copied = $state(false);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copyLink() {
		await navigator.clipboard.writeText(location.origin + resourcePath);
		copied = true;
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copied = false), 1500);
	}
</script>

<div class="vp">
	{#if canAdminister}
		<Menu bind:open={pickerOpen}>
			{#snippet trigger({ toggle })}
				<button class="btn btn--sm" onclick={toggle} aria-haspopup="menu">
					<Icon name={current.icon} />
					{current.label}
					<Icon name="chevron" />
				</button>
			{/snippet}
			<div class="menu-label">Who can see this</div>
			{#each OPTIONS as option (option.value)}
				<button
					role="menuitemradio"
					aria-checked={visibility === option.value}
					onclick={() => {
						pickerOpen = false;
						if (option.value !== visibility) onchange(option.value);
					}}
				>
					<Icon name={option.icon} />
					<span class="vp-opt">
						<span>{option.label}</span>
						<span class="vp-hint">{option.hint}</span>
					</span>
					{#if visibility === option.value}
						<span style="flex:1"></span><Icon name="check" />
					{/if}
				</button>
			{/each}
		</Menu>
	{:else}
		<span class="badge"><Icon name={current.icon} /> {current.label}</span>
	{/if}

	{#if visibility !== 'private'}
		<button class="btn btn--sm btn--ghost" onclick={copyLink} title="Copy the share link">
			<Icon name={copied ? 'check' : 'copy'} />
			{copied ? 'Copied' : 'Copy link'}
		</button>
	{/if}
</div>

{#if canAdminister}
	<p class="vp-hint" style="margin-top:var(--space-1)">{current.hint}.</p>
{/if}

<style>
	.vp {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex-wrap: wrap;
	}
	.vp-opt {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		gap: 1px;
	}
	.vp-hint {
		font-size: var(--text-xs);
		color: var(--ink-3);
		line-height: var(--leading-ui);
		text-wrap: pretty;
	}
	/* Menu rows carry two-line options; loosen the nowrap the side-groups set. */
	.vp :global(.menu button) {
		white-space: normal;
	}
</style>
