<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import { routes } from '$lib/routes';
	import type { LabelView } from '$lib/types';

	/**
	 * The board's label filter. `compact` is the phone's form: an icon that
	 * turns blue and counts the chosen labels, so hidden cards are never a
	 * surprise.
	 */
	let {
		labels,
		selected,
		onchange,
		compact = false
	}: {
		labels: LabelView[];
		selected: string[];
		onchange: (selected: string[]) => void;
		compact?: boolean;
	} = $props();

	function toggleLabel(id: string) {
		const isSelected = selected.includes(id);
		onchange(isSelected ? selected.filter((other) => other !== id) : [...selected, id]);
	}
</script>

<Menu align="right">
	{#snippet trigger({ toggle })}
		{#if compact}
			<button
				class="btn btn--ghost btn--icon compact"
				class:compact--on={selected.length > 0}
				onclick={toggle}
			>
				<Icon name="filter" label="Filter" />
				{#if selected.length}<span class="count">{selected.length}</span>{/if}
			</button>
		{:else}
			<button class="btn btn--sm" onclick={toggle}>
				<Icon name="filter" /> Filter
				{#if selected.length}<span class="badge">{selected.length}</span>{/if}
			</button>
		{/if}
	{/snippet}

	<div class="menu-label">Labels</div>
	{#each labels as label (label.id)}
		<button
			role="menuitemcheckbox"
			aria-checked={selected.includes(label.id)}
			onclick={() => toggleLabel(label.id)}
		>
			<i class="swatch l-{label.color}"></i>
			{label.name}
			{#if selected.includes(label.id)}<Icon name="check" />{/if}
		</button>
	{:else}
		<a href={routes.settings()}>Create the first label</a>
	{/each}
	{#if selected.length}
		<hr />
		<button onclick={() => onchange([])}>Clear filter</button>
	{/if}
</Menu>

<style>
	/* The filter menu's label swatch: the same dot as `.label i`, without the
	   chip around it. */
	.swatch {
		width: 7px;
		height: 7px;
		border-radius: 2px;
		background: var(--label-c);
		flex: 0 0 auto;
	}

	.compact {
		position: relative;
	}
	.compact--on {
		background: var(--accent-wash);
		color: var(--accent);
	}
	.compact .count {
		position: absolute;
		top: -5px;
		right: -5px;
		min-width: 16px;
		height: 16px;
		padding: 0 4px;
		border-radius: 8px;
		background: var(--accent-fill);
		color: var(--accent-ink);
		font: 600 10px/16px var(--font-ui);
		text-align: center;
	}
</style>
