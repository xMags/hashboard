<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import PrincipalSet from '$lib/components/PrincipalSet.svelte';
	import { dueState, eventTime } from '$lib/format';
	import { labelClass } from '$lib/labels';
	import type { CardView, LabelView, PrincipalView } from '$lib/types';

	/**
	 * A card as it appears on a board.
	 *
	 * Labels compress to bars rather than named chips: at 264px a column has
	 * room for a title or for label names, not both, and the title is what you
	 * are scanning for. The names are still there on hover.
	 */
	let {
		card,
		labels,
		principals,
		meId = null,
		onopen
	}: {
		card: CardView;
		labels: Record<string, LabelView>;
		principals: Record<string, PrincipalView>;
		meId?: string | null;
		onopen: (id: string) => void;
	} = $props();

	const cardLabels = $derived(card.labelIds.flatMap((id) => (labels[id] ? [labels[id]] : [])));
	const assignees = $derived(
		card.assigneeIds.flatMap((id) => (principals[id] ? [principals[id]] : []))
	);
	const due = $derived(dueState(card.dueAt));
</script>

<button class="card" data-card-id={card.id} onclick={() => onopen(card.id)} aria-label={card.title}>
	{#if cardLabels.length}
		<div class="dots">
			{#each cardLabels as label (label.id)}
				<i class={labelClass(label.color)} title={label.name}></i>
			{/each}
		</div>
	{/if}

	<div class="ttl">{card.title}</div>

	{#if card.hasDescription || card.commentCount || card.dueAt || assignees.length || card.visibility !== 'private'}
		<div class="meta">
			{#if card.hasDescription}
				<span class="g" title="Has a description"><Icon name="doc" /></span>
			{/if}
			{#if card.commentCount}
				<span class="g" title="{card.commentCount} comments">
					<Icon name="comment" />
					{card.commentCount}
				</span>
			{/if}
			{#if card.dueAt}
				<!-- Overdue is NOT magenta. A late card is late, not broken or
				     gone; weight and full ink carry it instead. -->
				<span class="g" class:due--soon={due === 'soon'} class:due--over={due === 'overdue'}>
					<Icon name="clock" />
					{eventTime(card.dueAt)}
				</span>
			{/if}
			{#if card.visibility === 'public'}
				<span class="badge"><Icon name="globe" /> public</span>
			{:else if card.visibility === 'link-read' || card.visibility === 'link-write'}
				<span class="badge"><Icon name="link" /> link</span>
			{/if}
			<PrincipalSet principals={assignees} {meId} max={3} />
		</div>
	{/if}
</button>
