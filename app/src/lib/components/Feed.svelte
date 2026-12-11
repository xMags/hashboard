<script lang="ts">
	import { describeActivity, groupFeed, type FeedContext } from '$lib/activity-text';
	import Principal from '$lib/components/Principal.svelte';
	import { eventTime, isoInstant } from '$lib/format';
	import type { FeedItemView, PrincipalView } from '$lib/types';

	/**
	 * The activity feed.
	 *
	 * This is where "agents are first-class" is either true or a slogan: an
	 * agent event is rendered by exactly the same rule as a human one, with the
	 * same avatar treatment and the same phrasing. The only difference visible
	 * anywhere is the shape of the avatar.
	 */
	let {
		items,
		principals,
		meId = null,
		context = 'global'
	}: {
		items: FeedItemView[];
		principals: Record<string, PrincipalView>;
		meId?: string | null;
		context?: FeedContext;
	} = $props();

	/**
	 * Runs of like events by one person fold into one row ("linked 14 cards to
	 * this document"); its count opens the run in place. Grouping is a reading
	 * aid, never a summary that hides anything: every event is one click away.
	 */
	const rows = $derived(groupFeed(items, context));
	/** Opened groups, by their newest event's id (stable across reloads of the feed). */
	let opened = $state<Record<string, boolean>>({});
</script>

{#snippet event(item: (typeof items)[number], nested: boolean)}
	{@const phrase = describeActivity(item, context)}
	{@const actor = principals[item.actorId]}
	<div class="ev" class:nested>
		{#if actor}
			<Principal principal={actor} me={actor.id === meId} />
		{/if}
		<span class="txt">
			<b>{actor?.displayName ?? 'someone'}</b>
			{phrase.lead}
			{#if phrase.subject}
				{#if phrase.subject.href}
					<a href={phrase.subject.href}><em>{phrase.subject.label}</em></a>
				{:else}
					<em>{phrase.subject.label}</em>
				{/if}
			{/if}
			{#if phrase.tail}<em>{phrase.tail}</em>{/if}
		</span>
		<time class="when" datetime={isoInstant(item.createdAt)}>{eventTime(item.createdAt)}</time>
	</div>
{/snippet}

<div class="feed">
	{#each rows as row (row.kind === 'one' ? row.item.id : `g:${row.items[0].id}`)}
		{#if row.kind === 'one'}
			{@render event(row.item, false)}
		{:else}
			{@const first = row.items[0]}
			{@const actor = principals[first.actorId]}
			{@const open = opened[first.id] ?? false}
			<div class="ev">
				{#if actor}
					<Principal principal={actor} me={actor.id === meId} />
				{/if}
				<span class="txt">
					<b>{actor?.displayName ?? 'someone'}</b>
					{row.phrase.lead}
					<button
						class="count-toggle"
						aria-expanded={open}
						onclick={() => (opened = { ...opened, [first.id]: !open })}
						><em>{row.phrase.count}</em></button
					>
					{#if row.phrase.subject}
						{row.phrase.subject.prefix}
						{#if row.phrase.subject.href}
							<a href={row.phrase.subject.href}><em>{row.phrase.subject.label}</em></a>
						{:else}
							<em>{row.phrase.subject.label}</em>
						{/if}
					{/if}
					{#if row.phrase.tail}<em>{row.phrase.tail}</em>{/if}
				</span>
				<time class="when" datetime={isoInstant(first.createdAt)}>{eventTime(first.createdAt)}</time
				>
			</div>
			{#if open}
				{#each row.items as item (item.id)}
					{@render event(item, true)}
				{/each}
			{/if}
		{/if}
	{/each}
</div>

<style>
	/* The feed's link colour is inherited from `.ev .txt em` so a linked
	   subject reads identically to an unlinked one until you hover it; the
	   feed is a log to scan, not a list of calls to action. */
	.feed a {
		text-decoration: none;
		border-bottom: 1px solid transparent;
	}
	.feed a:hover {
		border-bottom-color: var(--accent);
	}
	.feed a:hover :global(em) {
		color: var(--accent);
	}
	/* The count reads as part of the sentence, like a linked subject, and
	   says it opens with the same hover underline. */
	.count-toggle {
		all: unset;
		cursor: pointer;
		border-bottom: 1px solid transparent;
	}
	.count-toggle:hover,
	.count-toggle[aria-expanded='true'] {
		border-bottom-color: var(--accent);
	}
	.count-toggle:hover :global(em) {
		color: var(--accent);
	}
	.count-toggle:focus-visible {
		outline: var(--focus-width) solid var(--accent);
		outline-offset: 2px;
		border-radius: 2px;
	}
	/* A group's events, opened: indented under the row that summarised them. */
	.nested {
		padding-left: var(--space-6);
	}
</style>
