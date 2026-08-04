<script lang="ts">
	import { describeActivity, type FeedContext } from '$lib/activity-text';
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
</script>

<div class="feed">
	{#each items as item (item.id)}
		{@const phrase = describeActivity(item, context)}
		{@const actor = principals[item.actorId]}
		<div class="ev">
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
	{/each}
</div>

<style>
	/* The feed's link colour is inherited from `.ev .txt em` so a linked
	   subject reads identically to an unlinked one until you hover it — the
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
</style>
