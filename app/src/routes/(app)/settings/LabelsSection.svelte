<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import Dialog from '$lib/components/Dialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import { DEFAULT_LABEL_COLOR, LABEL_COLORS, isLabelColor, type LabelColor } from '$lib/labels';
	import SettingsSection from './SettingsSection.svelte';
	import type { PageData } from './$types';

	type UsedLabel = PageData['labels'][number];

	let { labels }: { labels: UsedLabel[] } = $props();

	/** The label being changed; null while making a new one. */
	let editing = $state<UsedLabel | null>(null);
	let formOpen = $state(false);
	let confirmingDelete = $state(false);

	let name = $state('');
	let color = $state<LabelColor>(DEFAULT_LABEL_COLOR);
	let busy = $state(false);

	const cardCount = (count: number) => `${count} ${count === 1 ? 'card' : 'cards'}`;

	function openForm(label: UsedLabel | null) {
		editing = label;
		name = label?.name ?? '';
		color = label && isLabelColor(label.color) ? label.color : DEFAULT_LABEL_COLOR;
		formOpen = true;
	}

	async function save() {
		if (!name.trim() || busy) return;
		const values = { name: name.trim(), color };
		const id = editing?.id;

		busy = true;
		const ok = id
			? await change(() => api.patch(`/labels/${id}`, values), 'Could not change the label')
			: await change(() => api.post('/labels', values), 'Could not create the label');
		busy = false;
		if (ok) formOpen = false;
	}

	function remove() {
		confirmingDelete = false;
		const id = editing?.id;
		if (id) change(() => api.delete(`/labels/${id}`), 'Could not delete the label');
	}
</script>

<SettingsSection
	id="labels"
	title="Labels"
	about="Shared by every board. Choose one to rename, recolour or delete it."
>
	{#snippet action()}
		<button class="btn btn--sm" onclick={() => openForm(null)}>
			<Icon name="plus" /> New label
		</button>
	{/snippet}

	{#if labels.length}
		<div class="labels">
			{#each labels as label (label.id)}
				<button class="tile" onclick={() => openForm(label)}>
					<LabelChip {label} />
					<span class="usage">{cardCount(label.usageCount)}</span>
				</button>
			{/each}
		</div>
	{:else}
		<div class="panel">
			<p class="none">No labels yet. A label names a kind of work, like bug or design.</p>
		</div>
	{/if}
</SettingsSection>

<Dialog bind:open={formOpen} title={editing ? 'Edit label' : 'New label'} onsubmit={save}>
	<div class="field">
		<label for="label-name">Name</label>
		<input class="input" id="label-name" bind:value={name} data-autofocus />
	</div>
	<div class="field">
		<span id="label-colour">Colour</span>
		<div class="swatches" role="group" aria-labelledby="label-colour">
			{#each LABEL_COLORS as option (option)}
				<button
					class="swatch l-{option}"
					title={option}
					aria-label={option}
					aria-pressed={color === option}
					onclick={() => (color = option)}
				>
					{#if color === option}<Icon name="check" />{/if}
				</button>
			{/each}
		</div>
	</div>
	{#snippet footer()}
		{#if editing}
			<button
				class="btn btn--sm btn--danger-ghost delete"
				onclick={() => {
					formOpen = false;
					confirmingDelete = true;
				}}
			>
				<Icon name="trash" /> Delete
			</button>
		{/if}
		<button class="btn btn--sm" onclick={() => (formOpen = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!name.trim() || busy} onclick={save}>
			{editing ? 'Save' : 'Create label'}
		</button>
	{/snippet}
</Dialog>

<Dialog bind:open={confirmingDelete} title="Delete label">
	<p class="dialog-text">
		{#if editing?.usageCount}
			<b>{editing.name}</b> comes off {cardCount(editing.usageCount)}. This can't be undone.
		{:else}
			<b>{editing?.name}</b> isn't on any card. This can't be undone.
		{/if}
	</p>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmingDelete = false)}>Cancel</button>
		<button class="btn btn--sm btn--danger" onclick={remove}>
			<Icon name="trash" /> Delete label
		</button>
	{/snippet}
</Dialog>

<style>
	.labels {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 12px;
	}
	.tile {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-3);
		min-width: 0;
		height: 48px;
		padding-inline: var(--space-4);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		background: var(--surface);
		cursor: pointer;
		transition: border-color var(--motion-ui) var(--ease);
	}
	.tile:hover {
		border-color: var(--line-control);
	}
	.usage {
		font-size: var(--text-sm);
		font-variant-numeric: tabular-nums;
		color: var(--ink-3);
		white-space: nowrap;
	}
	.none {
		padding: 14px var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}

	.swatches {
		display: flex;
		flex-wrap: wrap;
		gap: var(--space-2);
	}
	.swatch {
		display: grid;
		place-items: center;
		width: 32px;
		height: 32px;
		padding: 0;
		border: none;
		border-radius: var(--radius-sm);
		background: var(--label-c);
		color: #fff;
		cursor: pointer;
	}
	.swatch :global(svg) {
		width: 16px;
		height: 16px;
		filter: drop-shadow(0 0 1px rgb(0 0 0 / 0.6));
	}
	.delete {
		margin-right: auto;
	}

	@media (max-width: 1280px) {
		.labels {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
	}
	@media (max-width: 560px) {
		.labels {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-2);
		}
	}
</style>
