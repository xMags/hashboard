<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import { longDate } from '$lib/format';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newOpen = $state(false);
	let displayName = $state('');
	let busy = $state(false);

	async function create() {
		if (!displayName.trim() || busy) return;
		busy = true;
		const ok = await attempt(
			() => api.post('/agents', { displayName: displayName.trim() }),
			'Could not create the agent'
		);
		busy = false;
		if (!ok) return;
		newOpen = false;
		displayName = '';
		await invalidateAll();
	}

	/**
	 * Deactivation is confirmed, reactivation is not. Turning an agent off takes
	 * it off every card it holds and those assignments do not come back; that
	 * is worth a sentence before it happens. Turning one back on takes nothing
	 * away, so it is a plain click.
	 */
	let disabling = $state<{ id: string; displayName: string; assigned: number } | null>(null);
	let confirmDisableOpen = $state(false);

	async function setEnabled(id: string, enabled: boolean) {
		if (busy) return;
		busy = true;
		const ok = await attempt(
			() => api.post(`/agents/${id}/${enabled ? 'enable' : 'disable'}`),
			enabled ? 'Could not reactivate the agent' : 'Could not deactivate the agent'
		);
		busy = false;
		if (ok) await invalidateAll();
	}

	/** The agent whose picture the shared file input is choosing. */
	let pictureFor = $state<string | null>(null);
	let pictureInput = $state<HTMLInputElement>();

	function choosePicture(id: string) {
		pictureFor = id;
		pictureInput?.click();
	}

	async function setPicture(file: File) {
		const id = pictureFor;
		if (!id || busy) return;
		busy = true;
		const ok = await attempt(
			() => api.upload(`/agents/${id}/avatar`, file, 'PUT'),
			'Could not set the picture'
		);
		busy = false;
		if (ok) await invalidateAll();
	}

	async function removePicture(id: string) {
		if (busy) return;
		busy = true;
		const ok = await attempt(
			() => api.delete(`/agents/${id}/avatar`),
			'Could not remove the picture'
		);
		busy = false;
		if (ok) await invalidateAll();
	}
</script>

<!-- One input for every row: which agent it is for is `pictureFor`. -->
<input
	bind:this={pictureInput}
	type="file"
	accept="image/png,image/jpeg,image/webp,image/gif"
	hidden
	onchange={(event) => {
		const file = event.currentTarget.files?.[0];
		if (file) setPicture(file);
		// Cleared so choosing the SAME file again still fires `change`.
		event.currentTarget.value = '';
	}}
/>

<svelte:head><title>Agents · hashboard</title></svelte:head>

<div class="page page--settings">
	<div class="page-hd">
		<div>
			<h1>Agents</h1>
			<p>
				An agent works with your access: it can see and do what you can. Everything it does is
				signed with its own name, so you can always tell its work from yours.
			</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> New agent
		</button>
	</div>

	<div class="panel">
		{#if data.agents.length}
			<div class="rows">
				{#each data.agents as agent (agent.id)}
					<div class="row" style="cursor:default;align-items:flex-start">
						<Principal
							principal={{
								kind: 'agent',
								displayName: agent.displayName,
								avatarUrl: agent.avatarUrl
							}}
							large
						/>
						<span class="info">
							<span class="nm" style="display:block">
								{agent.displayName}
								{#if agent.disabledAt}<span class="badge">deactivated</span>{/if}
							</span>
							<span class="sub">
								acts as {data.owner} · created {longDate(agent.createdAt)} ·
								{#if agent.disabledAt}
									deactivated {longDate(agent.disabledAt)}
								{:else}
									{agent.activeTokens}
									{agent.activeTokens === 1 ? 'active token' : 'active tokens'}
								{/if}
							</span>
							{#if agent.assigned.length}
								<span class="assigned">
									{#each agent.assigned.slice(0, 4) as card (card.id)}
										<a class="chip" href={routes.card(card.id)}>{card.title}</a>
									{/each}
									{#if agent.assigned.length > 4}
										<span class="sub">+{agent.assigned.length - 4} more</span>
									{/if}
								</span>
							{/if}
						</span>
						<div class="acts">
							<button class="btn btn--sm" disabled={busy} onclick={() => choosePicture(agent.id)}>
								<Icon name="image" />
								{agent.avatarUrl ? 'Change picture' : 'Add picture'}
							</button>
							{#if agent.avatarUrl}
								<button
									class="btn btn--sm btn--danger-ghost"
									disabled={busy}
									onclick={() => removePicture(agent.id)}
								>
									Remove picture
								</button>
							{/if}
							<a class="btn btn--sm" href={routes.tokens()}><Icon name="key" /> Tokens</a>
							{#if agent.disabledAt}
								<button
									class="btn btn--sm"
									disabled={busy}
									onclick={() => setEnabled(agent.id, true)}
								>
									Reactivate
								</button>
							{:else}
								<button
									class="btn btn--sm btn--ghost"
									disabled={busy}
									onclick={() => {
										disabling = {
											id: agent.id,
											displayName: agent.displayName,
											assigned: agent.assigned.length
										};
										confirmDisableOpen = true;
									}}
								>
									Deactivate
								</button>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		{:else}
			<Empty heading="No agents yet">
				Create one and give it a token, and it can use the API and the MCP endpoint with your
				access, under its own name.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="bot" /> New agent
					</button>
				{/snippet}
			</Empty>
		{/if}
	</div>
</div>

<Dialog bind:open={newOpen} title="New agent" onsubmit={create}>
	<div class="field">
		<label for="agent-name">Display name</label>
		<input
			class="input"
			id="agent-name"
			bind:value={displayName}
			data-autofocus
			placeholder="claude"
		/>
		<span class="hint">
			This is the name that appears on its comments and in the activity feed. It authorises as you;
			only the attribution is its own.
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={!displayName.trim() || busy}
			onclick={create}
		>
			Create agent
		</button>
	{/snippet}
</Dialog>

<!-- No `onsubmit`: there is no field here, and a confirmation should never be
     one stray Enter away. -->
<Dialog bind:open={confirmDisableOpen} title="Deactivate agent">
	{#if disabling}
		<p style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty">
			<b>{disabling.displayName}</b> can no longer sign in. Its tokens stop working as soon as you
			confirm, and anything it is in the middle of will fail.
			{#if disabling.assigned}
				It also comes off
				<b>
					{disabling.assigned}
					{disabling.assigned === 1 ? 'card' : 'cards'}
				</b>, and reactivating does not put it back on them.
			{/if}
		</p>
		<p
			style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty;margin-top:var(--space-3)"
		>
			Its comments and activity keep its name. There is no delete, deliberately: removing the
			principal would rewrite the history it authored.
		</p>
	{/if}
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmDisableOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--danger"
			onclick={() => {
				confirmDisableOpen = false;
				if (disabling) setEnabled(disabling.id, false);
			}}
		>
			Deactivate
		</button>
	{/snippet}
</Dialog>

<style>
	.assigned {
		display: flex;
		flex-wrap: wrap;
		gap: 6px;
		margin-top: var(--space-2);
		align-items: center;
	}
	.assigned .chip {
		text-decoration: none;
		max-width: 32ch;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
