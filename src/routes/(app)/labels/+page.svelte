<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import { DEFAULT_LABEL_COLOR, LABEL_COLORS, type LabelColor } from '$lib/labels';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newOpen = $state(false);
	let name = $state('');
	let color = $state<LabelColor>(DEFAULT_LABEL_COLOR);
	let busy = $state(false);

	async function create() {
		if (!name.trim() || busy) return;
		busy = true;
		const ok = await attempt(
			() => api.post('/labels', { name: name.trim(), color }),
			'Could not create the label'
		);
		busy = false;
		if (!ok) return;
		newOpen = false;
		name = '';
		color = DEFAULT_LABEL_COLOR;
		await invalidateAll();
	}

	async function recolor(id: string, next: LabelColor) {
		const ok = await attempt(
			() => api.patch(`/labels/${id}`, { color: next }),
			'Could not recolour the label'
		);
		if (ok) await invalidateAll();
	}

	async function rename(id: string, next: string, previous: string) {
		if (!next.trim() || next === previous) return;
		const ok = await attempt(
			() => api.patch(`/labels/${id}`, { name: next.trim() }),
			'Could not rename the label'
		);
		if (ok) await invalidateAll();
	}

	// Deleting a label strips it from every card carrying it — confirmed first.
	let deleting = $state<{ id: string; name: string; usageCount: number } | null>(null);
	let confirmOpen = $state(false);

	async function remove(id: string) {
		const ok = await attempt(() => api.delete(`/labels/${id}`), 'Could not delete the label');
		if (ok) await invalidateAll();
	}
</script>

<svelte:head><title>Labels — hashboard</title></svelte:head>

<div class="page page--settings">
	<div class="page-hd">
		<div>
			<h1>Labels</h1>
			<p>
				One instance-wide palette. Card metadata must not depend on placement, so a loose card and a
				board card share the same labels and moving a card never invalidates them.
			</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> New label
		</button>
	</div>

	<div class="panel">
		{#if data.labels.length}
			<div class="rows">
				{#each data.labels as label (label.id)}
					<div class="row" style="cursor:default">
						<LabelChip {label} />
						<input
							class="inline-edit labelname"
							value={label.name}
							onblur={(e) => rename(label.id, e.currentTarget.value, label.name)}
							onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
							aria-label="Label name"
						/>
						<span class="swatches">
							{#each LABEL_COLORS as option (option)}
								<button
									class="swatch l-{option}"
									class:swatch--on={label.color === option}
									title={option}
									aria-label="Set colour to {option}"
									aria-pressed={label.color === option}
									onclick={() => recolor(label.id, option)}
								></button>
							{/each}
						</span>
						<span class="data">
							{label.usageCount}
							{label.usageCount === 1 ? 'card' : 'cards'}
						</span>
						<button
							class="btn btn--sm btn--ghost"
							onclick={() => {
								deleting = label;
								confirmOpen = true;
							}}
						>
							<Icon name="trash" label="Delete {label.name}" />
						</button>
					</div>
				{/each}
			</div>
		{:else}
			<Empty heading="No labels yet">
				A fixed palette of eight, rendered as a dot beside the name — never a saturated fill. The
				name carries the meaning; the hue is just a fast index.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="plus" /> New label
					</button>
				{/snippet}
			</Empty>
		{/if}
	</div>

	<p class="note">
		Magenta is deliberately absent from the palette. It is the alert hue — "something is broken or
		gone" — and a user-creatable magenta label would empty it of meaning within a week.
	</p>
</div>

<Dialog bind:open={confirmOpen} title="Delete label">
	{#if deleting}
		<p style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty">
			Deleting <b>{deleting.name}</b> removes it from
			{deleting.usageCount === 1 ? 'the 1 card' : `all ${deleting.usageCount} cards`} carrying it. There
			is no undo.
		</p>
	{/if}
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--danger"
			onclick={() => {
				confirmOpen = false;
				if (deleting) remove(deleting.id);
			}}
		>
			<Icon name="trash" /> Delete label
		</button>
	{/snippet}
</Dialog>

<Dialog bind:open={newOpen} title="New label" onsubmit={create}>
	<div class="field">
		<label for="label-name">Name</label>
		<input class="input" id="label-name" bind:value={name} data-autofocus placeholder="api" />
	</div>
	<div class="field">
		<span id="label-colour">Colour</span>
		<span class="swatches" role="group" aria-labelledby="label-colour">
			{#each LABEL_COLORS as option (option)}
				<button
					class="swatch swatch--lg l-{option}"
					class:swatch--on={color === option}
					title={option}
					aria-label={option}
					aria-pressed={color === option}
					onclick={() => (color = option)}
				></button>
			{/each}
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!name.trim() || busy} onclick={create}>
			Create label
		</button>
	{/snippet}
</Dialog>

<style>
	.labelname {
		flex: 1;
		max-width: 260px;
	}
	.swatches {
		display: flex;
		gap: 4px;
		align-items: center;
	}

	/* A label row is a name, an eight-colour picker, a count and a delete —
	   more than a phone can put on one line. Wrapping alone squeezed the name
	   down to two characters, so the two wide parts each take a full line and
	   only the short metadata shares one. */
	@media (max-width: 560px) {
		.labelname {
			flex: 1 0 100%;
			max-width: none;
			order: -1;
		}
		.swatches {
			flex: 1 0 100%;
			justify-content: space-between;
		}
	}
	.swatch {
		width: 16px;
		height: 16px;
		padding: 0;
		border-radius: var(--radius-xs);
		border: 1px solid var(--line-strong);
		background: var(--label-c);
		cursor: pointer;
		opacity: 0.45;
		transition: opacity var(--motion-ui) var(--ease);
	}
	.swatch:hover {
		opacity: 0.8;
	}
	.swatch--on {
		opacity: 1;
		border-color: var(--ink);
	}
	.swatch--lg {
		width: 24px;
		height: 24px;
	}
	.note {
		margin-top: var(--space-5);
		max-width: 62ch;
		color: var(--ink-3);
		font-size: var(--text-sm);
		line-height: var(--leading-ui);
		text-wrap: pretty;
	}
</style>
