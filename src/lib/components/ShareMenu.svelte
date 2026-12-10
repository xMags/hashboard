<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import type { Visibility } from '$lib/types';

	/**
	 * The one sharing control, used identically on boards, cards and documents.
	 *
	 * The button names the current mode, so who can see the thing is readable
	 * without opening anything. The menu holds the four modes (creator household
	 * only; everyone else sees them as information) and the two links worth
	 * copying: the page itself, and its markdown rendition, which is what you
	 * hand to an agent or `curl`.
	 *
	 * The canonical URL IS the share link (ids are unguessable), so "Copy link"
	 * copies exactly the address bar. It exists because handing someone access
	 * is the point of the link modes, not because the URL is secret.
	 */
	let {
		visibility,
		canAdminister,
		onchange,
		resourcePath,
		note
	}: {
		visibility: Visibility;
		/** Mode changes are creator-household only. */
		canAdminister: boolean;
		onchange: (visibility: Visibility) => void;
		/** Canonical path (`/cards/<id>`). */
		resourcePath: string;
		/** One line on what the mode applies to, e.g. a board's cascade. */
		note?: string;
	} = $props();

	const OPTIONS: Array<{
		value: Visibility;
		icon: 'lock' | 'link' | 'globe';
		label: string;
		hint: string;
	}> = [
		{ value: 'private', icon: 'lock', label: 'Private', hint: 'Only you and assignees' },
		{ value: 'link-read', icon: 'link', label: 'Anyone with the link can view', hint: '' },
		{ value: 'link-write', icon: 'link', label: 'Anyone with the link can edit', hint: '' },
		{
			value: 'public',
			icon: 'globe',
			label: 'Public',
			hint: 'Listed for everyone on this instance'
		}
	];
	const SHORT: Record<Visibility, string> = {
		private: 'Private',
		'link-read': 'Link',
		'link-write': 'Link',
		public: 'Public'
	};

	const current = $derived(OPTIONS.find((o) => o.value === visibility) ?? OPTIONS[0]);

	let open = $state(false);
	let copied = $state<'page' | 'md' | null>(null);
	let copyTimer: ReturnType<typeof setTimeout> | undefined;

	async function copy(kind: 'page' | 'md') {
		const url = location.origin + resourcePath + (kind === 'md' ? '.md' : '');
		try {
			await navigator.clipboard.writeText(url);
		} catch {
			// Clipboard access can be denied (insecure origin, or the user said
			// no). Claiming a copy that did not happen is worse than doing nothing.
			return;
		}
		copied = kind;
		clearTimeout(copyTimer);
		copyTimer = setTimeout(() => (copied = null), 1500);
	}
</script>

<Menu bind:open align="right">
	{#snippet trigger({ toggle })}
		<button class="btn btn--sm" onclick={toggle} aria-haspopup="menu" aria-expanded={open}>
			<Icon name={current.icon} />
			{SHORT[visibility]} · Share
		</button>
	{/snippet}

	<div class="share">
		<div class="menu-label">Who can see this</div>
		{#each OPTIONS as option (option.value)}
			<button
				role="menuitemradio"
				aria-checked={visibility === option.value}
				disabled={!canAdminister && visibility !== option.value}
				onclick={() => {
					if (!canAdminister) return;
					open = false;
					if (option.value !== visibility) onchange(option.value);
				}}
			>
				<Icon name={option.icon} />
				<span class="opt">
					<span>{option.label}</span>
					{#if option.hint}<span class="hint">{option.hint}</span>{/if}
				</span>
				{#if visibility === option.value}<Icon name="check" />{/if}
			</button>
		{/each}
		{#if note}<p class="hint note">{note}</p>{/if}
		{#if !canAdminister}<p class="hint note">Only the owner can change this.</p>{/if}
		<hr />
		<button onclick={() => copy('page')}>
			<Icon name={copied === 'page' ? 'check' : 'link'} />
			{copied === 'page' ? 'Link copied' : 'Copy link'}
		</button>
		<button onclick={() => copy('md')}>
			<Icon name={copied === 'md' ? 'check' : 'code'} />
			{copied === 'md' ? 'Markdown link copied' : 'Copy markdown link'}
		</button>
	</div>
</Menu>

<style>
	.share {
		display: contents;
	}
	/* Wide enough that every option's name fits on one line. */
	:global(.menu:has(> .share)) {
		width: 300px;
	}
	.share :global(button) {
		white-space: normal;
	}
	.share :global(button[disabled]) {
		opacity: 0.55;
		cursor: default;
	}
	.opt {
		flex: 1;
		display: flex;
		flex-direction: column;
		gap: 1px;
		min-width: 0;
	}
	.hint {
		font-size: var(--text-xs);
		color: var(--ink-3);
		line-height: var(--leading-ui);
		text-wrap: pretty;
	}
	.note {
		padding: var(--space-1) var(--space-2) var(--space-1);
	}
</style>
