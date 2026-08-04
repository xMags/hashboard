<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import { compactAge, isoDate } from '$lib/format';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newOpen = $state(false);
	let name = $state('');
	// Defaults to yourself; from then on the select owns it.
	let principalId = $state(untrack(() => data.me?.id ?? ''));
	let expires = $state('');
	let busy = $state(false);

	/** The raw token, shown exactly once. It is not stored anywhere. */
	let issued = $state<{ raw: string; name: string } | null>(null);
	let copied = $state(false);

	const active = $derived(data.tokens.filter((t) => !t.revokedAt));
	const revoked = $derived(data.tokens.filter((t) => t.revokedAt));

	async function create() {
		if (!name.trim() || busy) return;
		busy = true;
		let result: { raw: string } | null = null;
		await attempt(async () => {
			result = await api.post<{ raw: string }>('/tokens', {
				name: name.trim(),
				principalId,
				expiresAt: expires ? new Date(expires).toISOString() : undefined
			});
		}, 'Could not issue the token');
		busy = false;
		if (!result) return;
		issued = { raw: (result as { raw: string }).raw, name: name.trim() };
		newOpen = false;
		name = '';
		expires = '';
		await invalidateAll();
	}

	async function copy() {
		if (!issued) return;
		try {
			await navigator.clipboard.writeText(issued.raw);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Clipboard denied; the value is on screen to select by hand.
		}
	}

	// Revocation kills a credential something may be depending on — confirmed.
	let revoking = $state<{ id: string; name: string } | null>(null);
	let confirmRevokeOpen = $state(false);

	async function revoke(id: string) {
		const ok = await attempt(() => api.delete(`/tokens/${id}`), 'Could not revoke the token');
		if (ok) await invalidateAll();
	}
</script>

<svelte:head><title>API tokens — hashboard</title></svelte:head>

<div class="page page--settings">
	<div class="page-hd">
		<div>
			<h1>API tokens</h1>
			<p>
				Bearer tokens for <code class="tag-mono">/api/v1</code> and
				<code class="tag-mono">/mcp</code>. Agents authenticate with these — there is no sign-in
				page for a machine, and an unauthenticated API request gets a plain
				<code class="tag-mono">401</code>, never a redirect.
			</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> Issue token
		</button>
	</div>

	{#if issued}
		<div class="alert alert--info" style="margin-bottom:var(--space-6)">
			<Icon name="key" />
			<div style="flex:1;min-width:0">
				<!-- The name is the user's own text and must not be interpolated
				     into the sentence: a token called "seed script" turned the
				     headline into "Copy seed script now", which reads as an
				     instruction to copy a script. It sits beside the sentence
				     instead, where it can say anything without changing what the
				     sentence means. -->
				<strong>Copy this token now <span class="tokname">{issued.name}</span></strong>
				<span>
					Only a hash is stored, so this is the only time the value exists. If you lose it, revoke
					this token and issue another.
				</span>
				<code class="raw">{issued.raw}</code>
			</div>
			<div style="display:flex;gap:var(--space-2);align-items:flex-start">
				<button class="btn btn--sm" onclick={copy}>
					<Icon name={copied ? 'check' : 'copy'} />
					{copied ? 'Copied' : 'Copy'}
				</button>
				<button class="btn btn--sm btn--ghost" onclick={() => (issued = null)}>
					<Icon name="x" label="Dismiss" />
				</button>
			</div>
		</div>
	{/if}

	<div class="panel">
		{#if active.length}
			<div class="rows">
				{#each active as token (token.id)}
					{@const bearer = data.bearers.find((p) => p.id === token.principalId)}
					<div class="row" style="cursor:default">
						{#if bearer}<Principal principal={bearer} me={bearer.id === data.me?.id} />{/if}
						<span style="min-width:0;flex:1">
							<span class="nm" style="display:block">{token.name}</span>
							<span class="sub">
								{bearer?.displayName ?? 'unknown'} ·
								{#if token.lastUsedAt}last used {compactAge(token.lastUsedAt)}{:else}never used{/if}
								{#if token.expiresAt}
									· expires {isoDate(token.expiresAt)}{/if}
							</span>
						</span>
						<span class="data">issued {isoDate(token.createdAt)}</span>
						<button
							class="btn btn--sm btn--ghost"
							onclick={() => {
								revoking = token;
								confirmRevokeOpen = true;
							}}
						>
							Revoke
						</button>
					</div>
				{/each}
			</div>
		{:else}
			<Empty heading="No active tokens">
				Issue one for yourself to script against the API, or for an agent so it can act on its own
				behalf over MCP.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="key" /> Issue token
					</button>
				{/snippet}
			</Empty>
		{/if}
	</div>

	{#if revoked.length}
		<h2 class="revoked-hd">Revoked</h2>
		<div class="panel">
			<div class="rows">
				{#each revoked as token (token.id)}
					<div class="row" style="cursor:default;opacity:.6">
						<Icon name="key" />
						<span class="nm" style="flex:1">{token.name}</span>
						<span class="data">revoked {isoDate(token.revokedAt!)}</span>
					</div>
				{/each}
			</div>
		</div>
	{/if}
</div>

<Dialog bind:open={confirmRevokeOpen} title="Revoke token">
	{#if revoking}
		<p style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty">
			Anything still authenticating with <b>{revoking.name}</b> stops working immediately — an agent mid-task
			included. Revocation cannot be undone; issue a new token instead.
		</p>
	{/if}
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmRevokeOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--danger"
			onclick={() => {
				confirmRevokeOpen = false;
				if (revoking) revoke(revoking.id);
			}}
		>
			Revoke token
		</button>
	{/snippet}
</Dialog>

<Dialog bind:open={newOpen} title="Issue an API token" onsubmit={create}>
	<div class="field">
		<label for="token-name">Name</label>
		<input
			class="input"
			id="token-name"
			bind:value={name}
			data-autofocus
			placeholder="claude on the laptop"
		/>
		<span class="hint">For your own reference — it identifies the credential, not the bearer.</span>
	</div>
	<div class="field">
		<label for="token-bearer">Acts as</label>
		<select class="input" id="token-bearer" bind:value={principalId}>
			{#each data.bearers as bearer (bearer.id)}
				<option value={bearer.id}>
					{bearer.displayName}{bearer.kind === 'agent' ? ' · agent' : ''}
				</option>
			{/each}
		</select>
		<span class="hint">
			Yourself, or an agent you own. Either way the token carries your permissions; only the
			attribution differs.
		</span>
	</div>
	<div class="field">
		<label for="token-expiry">Expires</label>
		<input class="input" id="token-expiry" type="date" bind:value={expires} />
		<span class="hint">Optional. Blank means it lasts until revoked.</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!name.trim() || busy} onclick={create}>
			Issue token
		</button>
	{/snippet}
</Dialog>

<style>
	/* Set apart from the sentence, and in the mono face the rest of the page
	   uses for user-supplied identifiers. */
	.tokname {
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-2);
		margin-left: var(--space-2);
	}
	.raw {
		display: block;
		margin-top: var(--space-3);
		padding: var(--space-2) var(--space-3);
		background: var(--ground);
		border: 1px solid var(--line);
		border-radius: var(--radius-xs);
		font: 400 var(--text-xs) / 1.5 var(--font-mono);
		color: var(--ink);
		word-break: break-all;
		user-select: all;
	}
	.revoked-hd {
		font: 600 var(--text-lg) / 1 var(--font-display);
		letter-spacing: var(--tracking-display);
		margin: var(--space-8) 0 var(--space-3);
	}
</style>
