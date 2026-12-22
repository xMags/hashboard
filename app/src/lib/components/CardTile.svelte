<script lang="ts">
	import { splitCardTitle } from '$lib/board-columns';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import PrincipalSet from '$lib/components/PrincipalSet.svelte';
	import { dueLabel, dueState } from '$lib/format';
	import type { CardView, LabelView, PrincipalView } from '$lib/types';

	/**
	 * A card as it appears on a board: its title, then quietly what is attached
	 * to it. A labelled card has two lines, title above and details below. One
	 * without labels stays a single line, so a plain board is a compact list.
	 *
	 * Labels show their names, because a colour alone means nothing to anyone
	 * who didn't pick it. Nothing that every card has (a description) earns a
	 * mark of its own.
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

	const title = $derived(splitCardTitle(card.title));
	const cardLabels = $derived(card.labelIds.flatMap((id) => (labels[id] ? [labels[id]] : [])));
	const hasLabels = $derived(cardLabels.length > 0);
	const assignees = $derived(
		card.assigneeIds.flatMap((id) => (principals[id] ? [principals[id]] : []))
	);
	const due = $derived(dueState(card.dueAt));
	const shared = $derived(card.visibility !== 'private');
</script>

{#snippet number()}
	{#if title.number}<span class="num">{title.number}</span>{/if}
{/snippet}

<button
	class="card"
	class:card--stacked={hasLabels}
	data-card-id={card.id}
	onclick={() => onopen(card.id)}
	aria-label={card.title}
>
	<span class="lead">
		{#if !hasLabels}{@render number()}{/if}
		<span class="ttl">{title.name}</span>
	</span>

	{#if hasLabels || card.commentCount || card.dueAt || assignees.length || shared}
		<span class="meta">
			{#each cardLabels as label (label.id)}
				<LabelChip {label} />
			{/each}
			{#if hasLabels}{@render number()}{/if}
			{#if card.dueAt}
				<!-- Overdue is carried by weight and full ink, plus the word in the
				     title, never by colour alone. -->
				<span
					class="g"
					class:due--soon={due === 'soon'}
					class:due--over={due === 'overdue'}
					title={due === 'overdue' ? 'Overdue' : 'Due'}
				>
					<Icon name="calendar" />
					{dueLabel(card.dueAt)}
				</span>
			{/if}
			{#if card.commentCount}
				<span class="g" title="{card.commentCount} comments">
					<Icon name="comment" />
					{card.commentCount}
				</span>
			{/if}
			{#if card.visibility === 'public'}
				<span class="g" title="Public"><Icon name="globe" /></span>
			{:else if shared}
				<span class="g" title="Shared by link"><Icon name="link" /></span>
			{/if}
			<PrincipalSet principals={assignees} {meId} max={3} />
		</span>
	{/if}
</button>
