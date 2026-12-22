<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import BoardMark from '$lib/components/BoardMark.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import TokenList from '$lib/components/TokenList.svelte';
	import { compactAge, longDate, timeAgo } from '$lib/format';
	import { routes } from '$lib/routes';
	import type { BoardView } from '$lib/types';
	import type { PageData } from './$types';

	/** One agent: where it has been working, what it is assigned, and its tokens. */
	let {
		agent,
		boards
	}: { agent: PageData['agents'][number]; boards: ReadonlyMap<string, BoardView> } = $props();

	const ACTIVE_NOW_MS = 10 * 60 * 1000;

	let menuOpen = $state(false);
	let creatingToken = $state(false);
	let confirmingDeactivate = $state(false);
	let confirmingRemovePicture = $state(false);
	let busy = $state(false);
	let pictureInput = $state<HTMLInputElement>();

	const isActiveNow = $derived(
		!agent.disabledAt &&
			agent.lastActiveAt !== null &&
			Date.now() - Date.parse(agent.lastActiveAt) < ACTIVE_NOW_MS
	);
	const status = $derived.by(() => {
		if (agent.disabledAt) return `Deactivated ${longDate(agent.disabledAt)}`;
		return agent.lastActiveAt ? `Active ${timeAgo(agent.lastActiveAt)}` : 'Not used yet';
	});

	const counted = (count: number, noun: string) =>
		count ? [`${count} ${noun}${count === 1 ? '' : 's'}`] : [];

	async function run(action: () => Promise<unknown>, whenItFails: string) {
		if (busy) return;
		busy = true;
		await change(action, whenItFails);
		busy = false;
	}

	const setPicture = (file: File) =>
		run(() => api.upload(`/agents/${agent.id}/avatar`, file, 'PUT'), 'Could not set the picture');

	const removePicture = () =>
		run(() => api.delete(`/agents/${agent.id}/avatar`), 'Could not remove the picture');

	const reactivate = () =>
		run(() => api.post(`/agents/${agent.id}/enable`), 'Could not reactivate the agent');

	const deactivate = () =>
		run(() => api.post(`/agents/${agent.id}/disable`), 'Could not deactivate the agent');
</script>

<input
	bind:this={pictureInput}
	type="file"
	accept="image/png,image/jpeg,image/webp,image/gif"
	hidden
	onchange={(event) => {
		const file = event.currentTarget.files?.[0];
		if (file) setPicture(file);
		// Cleared so choosing the same file again still counts as a change.
		event.currentTarget.value = '';
	}}
/>

<section class="panel" aria-label={agent.displayName}>
	<header>
		<Principal
			principal={{ kind: 'agent', displayName: agent.displayName, avatarUrl: agent.avatarUrl }}
		/>
		<div class="who">
			<h2>{agent.displayName}</h2>
			<p>
				{#if isActiveNow}<i class="dot"></i>{/if}
				{status}
			</p>
		</div>
		<Menu bind:open={menuOpen} align="right">
			{#snippet trigger({ toggle, open })}
				<button class="btn btn--icon" aria-expanded={open} disabled={busy} onclick={toggle}>
					<Icon name="more" label="Options for {agent.displayName}" />
				</button>
			{/snippet}
			{#snippet children({ close })}
				{@const choose = (action: () => void) => () => {
					close();
					action();
				}}
				<button role="menuitem" onclick={choose(() => pictureInput?.click())}>
					<Icon name="image" />
					{agent.avatarUrl ? 'Change picture' : 'Add picture'}
				</button>
				{#if agent.disabledAt}
					<button role="menuitem" onclick={choose(reactivate)}>
						<Icon name="check" /> Reactivate
					</button>
				{/if}
				{#if agent.avatarUrl}
					<button
						role="menuitem"
						class="danger"
						onclick={choose(() => (confirmingRemovePicture = true))}
					>
						<Icon name="trash" /> Remove picture
					</button>
				{/if}
				{#if !agent.disabledAt}
					<button
						role="menuitem"
						class="danger"
						onclick={choose(() => (confirmingDeactivate = true))}
					>
						<Icon name="x" /> Deactivate
					</button>
				{/if}
			{/snippet}
		</Menu>
	</header>

	<div class="columns">
		<div>
			{#if agent.assigned.length}
				<h3>Assigned</h3>
				<div class="rows">
					{#each agent.assigned as card (card.id)}
						{@const board = card.boardId ? boards.get(card.boardId) : undefined}
						<a class="row" href={routes.card(card.id)}>
							{#if board}<BoardMark {board} />{:else}<Icon name="inbox" />{/if}
							<span class="nm">{card.title}</span>
						</a>
					{/each}
				</div>
			{/if}

			<h3>Last 7 days</h3>
			{#if agent.work.length}
				<div class="rows">
					{#each agent.work as work (work.boardId)}
						{@const board = work.boardId ? boards.get(work.boardId) : undefined}
						<svelte:element
							this={board ? 'a' : 'div'}
							class="row"
							href={board && routes.board(board.id)}
						>
							{#if board}<BoardMark {board} />{:else}<Icon name="doc" />{/if}
							<span class="nm">{board?.name ?? 'Not on a board'}</span>
							<span class="count">
								{[...counted(work.cards, 'card'), ...counted(work.docs, 'document')].join(' · ')}
							</span>
							<time datetime={work.lastAt}>{compactAge(work.lastAt)}</time>
						</svelte:element>
					{/each}
				</div>
			{:else}
				<p class="quiet">Nothing this week.</p>
			{/if}
		</div>

		<div>
			<h3>Access</h3>
			<TokenList
				tokens={agent.tokens}
				principalId={agent.id}
				emptyText="No tokens. It needs one to use hashboard."
				bind:creating={creatingToken}
			/>
			{#if !agent.disabledAt}
				<button class="link add" onclick={() => (creatingToken = true)}>
					<Icon name="plus" /> New token
				</button>
			{/if}
		</div>
	</div>
</section>

<ConfirmDialog
	bind:open={confirmingDeactivate}
	title="Deactivate agent"
	confirmLabel="Deactivate"
	onconfirm={deactivate}
>
	<b>{agent.displayName}</b> stops working immediately, and so do its tokens.
	{#if agent.assignedTotal}
		It also comes off
		<b>{counted(agent.assignedTotal, 'card')[0]}</b>, and reactivating does not put it back.
	{/if}
	Everything it has done keeps its name.
</ConfirmDialog>

<ConfirmDialog bind:open={confirmingRemovePicture} title="Remove picture" onconfirm={removePicture}>
	<b>{agent.displayName}</b> goes back to its initials. This can't be undone, but you can add a picture
	again.
</ConfirmDialog>

<style>
	header {
		display: flex;
		align-items: center;
		gap: 14px;
		padding: var(--space-4);
		border-bottom: 1px solid var(--line);
	}
	header :global(.pr) {
		width: 44px;
		height: 44px;
		border-radius: 10px;
		font-size: 15px;
	}
	.who {
		flex: 1;
		min-width: 0;
	}
	h2 {
		overflow: hidden;
		font: 600 var(--text-md) / 1.3 var(--font-ui);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.who p {
		display: flex;
		align-items: center;
		gap: 7px;
		margin-top: 2px;
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.dot {
		width: 7px;
		height: 7px;
		border-radius: var(--radius-full);
		background: var(--ok);
	}

	.columns {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(300px, 26%);
	}
	.columns > div {
		min-width: 0;
		padding-block: 14px 6px;
	}
	.columns > div + div {
		border-left: 1px solid var(--line);
	}
	h3 {
		padding: 0 var(--space-4) 4px;
		font: 500 var(--text-sm) / 1.3 var(--font-ui);
		color: var(--ink-3);
	}
	.rows + h3 {
		margin-top: var(--space-4);
	}

	.row .nm {
		flex: 1;
	}
	/* As wide as a board's mark, so every name starts at the same place. */
	.row > :global(svg) {
		margin-inline: 2.5px;
	}
	.count,
	time {
		flex: 0 0 auto;
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		color: var(--ink-3);
	}
	time {
		min-width: 62px;
		text-align: right;
	}
	.quiet {
		padding: 10px var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.add {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-height: 32px;
		margin: 6px var(--space-4);
		padding: 0;
	}
	.add :global(svg) {
		width: 15px;
		height: 15px;
	}

	@media (max-width: 900px) {
		.columns {
			grid-template-columns: minmax(0, 1fr);
		}
		.columns > div + div {
			border-top: 1px solid var(--line);
			border-left: none;
		}
	}
	@media (max-width: 560px) {
		.row {
			flex-wrap: nowrap;
		}
		/* The project's name needs the room more. */
		time {
			display: none;
		}
		.add {
			min-height: 44px;
		}
	}
</style>
