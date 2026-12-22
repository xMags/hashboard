<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import AgentPanel from './AgentPanel.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let creating = $state(false);
	let displayName = $state('');
	let busy = $state(false);

	const boards = $derived(new Map(data.rail?.boards.map((board) => [board.id, board])));

	async function create() {
		if (!displayName.trim() || busy) return;
		busy = true;
		const ok = await change(
			() => api.post('/agents', { displayName: displayName.trim() }),
			'Could not create the agent'
		);
		busy = false;
		if (!ok) return;
		creating = false;
		displayName = '';
	}
</script>

<svelte:head><title>Agents · hashboard</title></svelte:head>

<div class="page page--fill">
	<div class="page-hd">
		<h1>Agents</h1>
		<span class="sp"></span>
		<button class="btn btn--primary" onclick={() => (creating = true)}>
			<Icon name="plus" /> New agent
		</button>
	</div>

	<div class="agents">
		{#each data.agents as agent (agent.id)}
			<AgentPanel {agent} {boards} />
		{:else}
			<div class="panel">
				<Empty heading="No agents yet">
					An agent works with your access, under its own name. Create one, then give it a token.
					{#snippet action()}
						<button class="btn btn--primary" onclick={() => (creating = true)}>
							<Icon name="plus" /> New agent
						</button>
					{/snippet}
				</Empty>
			</div>
		{/each}
	</div>
</div>

<Dialog bind:open={creating} title="New agent" onsubmit={create}>
	<div class="field">
		<label for="agent-name">Name</label>
		<input
			class="input"
			id="agent-name"
			bind:value={displayName}
			data-autofocus
			placeholder="claude"
		/>
		<span class="hint">
			It can see and do what you can. Everything it does is signed with this name.
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (creating = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={!displayName.trim() || busy}
			onclick={create}
		>
			Create agent
		</button>
	{/snippet}
</Dialog>

<style>
	.agents {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}
</style>
