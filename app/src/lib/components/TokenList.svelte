<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import Dialog from '$lib/components/Dialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import OneTimeSecret from '$lib/components/OneTimeSecret.svelte';
	import { isoDate, timeAgo } from '$lib/format';
	import type { TokenView } from '$lib/types';

	/**
	 * The API tokens of one person or agent, with the dialogs to issue and
	 * revoke them. The button that opens "New token" belongs to the page, which
	 * sets `creating`.
	 */
	let {
		tokens,
		principalId,
		emptyText,
		creating = $bindable(false)
	}: {
		tokens: TokenView[];
		principalId: string;
		emptyText: string;
		creating?: boolean;
	} = $props();

	let name = $state('');
	let expires = $state('');
	let busy = $state(false);

	/** The new token itself: shown once, because only its hash is stored. */
	let issuedToken = $state<string | null>(null);

	let revoking = $state<TokenView | null>(null);
	let confirmingRevoke = $state(false);
	let showRevoked = $state(false);

	const active = $derived(tokens.filter((token) => !token.revokedAt));
	const revoked = $derived(tokens.filter((token) => token.revokedAt));

	async function create() {
		if (!name.trim() || busy) return;
		busy = true;
		await change(async () => {
			const { raw } = await api.post<{ raw: string }>('/tokens', {
				name: name.trim(),
				principalId,
				expiresAt: expires ? new Date(expires).toISOString() : undefined
			});
			issuedToken = raw;
			creating = false;
			name = '';
			expires = '';
		}, 'Could not create the token');
		busy = false;
	}

	function revoke() {
		confirmingRevoke = false;
		const id = revoking?.id;
		if (id) change(() => api.delete(`/tokens/${id}`), 'Could not revoke the token');
	}

	function usage(token: TokenView): string {
		const used = token.lastUsedAt ? `Used ${timeAgo(token.lastUsedAt)}` : 'Never used';
		return token.expiresAt ? `${used} · expires ${isoDate(token.expiresAt)}` : used;
	}
</script>

{#if issuedToken}
	<OneTimeSecret
		title="Copy this token now"
		value={issuedToken}
		onclose={() => (issuedToken = null)}
	>
		It is shown only once. If you lose it, revoke it and create another.
	</OneTimeSecret>
{/if}

{#if active.length}
	<div class="rows">
		{#each active as token (token.id)}
			<div class="row">
				<Icon name="key" />
				<span class="about">
					<span class="nm">{token.name}</span>
					<span class="sub">{usage(token)}</span>
				</span>
				<button
					class="btn btn--sm btn--danger-ghost"
					onclick={() => {
						revoking = token;
						confirmingRevoke = true;
					}}
				>
					Revoke
				</button>
			</div>
		{/each}
	</div>
{:else}
	<p class="none">{emptyText}</p>
{/if}

{#if revoked.length}
	<button class="link toggle" onclick={() => (showRevoked = !showRevoked)}>
		{showRevoked ? 'Hide' : 'Show'}
		{revoked.length} revoked
	</button>
	{#if showRevoked}
		<div class="rows">
			{#each revoked as token (token.id)}
				<div class="row">
					<Icon name="key" />
					<span class="about">
						<span class="nm">{token.name}</span>
						<span class="sub">Revoked {isoDate(token.revokedAt!)}</span>
					</span>
				</div>
			{/each}
		</div>
	{/if}
{/if}

<Dialog bind:open={creating} title="New token" onsubmit={create}>
	<div class="field">
		<label for="token-name">Name</label>
		<input
			class="input"
			id="token-name"
			bind:value={name}
			data-autofocus
			placeholder="claude on the laptop"
		/>
		<span class="hint">Where it will be used, so you know which one to revoke.</span>
	</div>
	<div class="field">
		<label for="token-expiry">Expires</label>
		<input class="input" id="token-expiry" type="date" bind:value={expires} />
		<span class="hint">Optional. Left empty, it works until you revoke it.</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (creating = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!name.trim() || busy} onclick={create}>
			Create token
		</button>
	{/snippet}
</Dialog>

<Dialog bind:open={confirmingRevoke} title="Revoke token">
	<p class="dialog-text">
		Anything using <b>{revoking?.name}</b> stops working immediately. This can't be undone, but you can
		create a new token.
	</p>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmingRevoke = false)}>Cancel</button>
		<button class="btn btn--sm btn--danger" onclick={revoke}>Revoke token</button>
	{/snippet}
</Dialog>

<style>
	.about {
		display: flex;
		flex: 1;
		flex-direction: column;
		gap: 2px;
		min-width: 0;
	}
	.none {
		padding: 14px var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
		text-wrap: pretty;
	}
	.toggle {
		padding: 10px var(--space-4);
	}
	/* The word lines up with the edge, not the button's invisible box. */
	.row .btn {
		margin-right: -10px;
	}
</style>
