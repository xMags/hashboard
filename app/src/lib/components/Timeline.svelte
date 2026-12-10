<script lang="ts">
	import { describeActivity, type FeedContext } from '$lib/activity-text';
	import CommentComposer from '$lib/components/CommentComposer.svelte';
	import CommentItem from '$lib/components/CommentItem.svelte';
	import { eventTime, isoInstant } from '$lib/format';
	import type { CommentView, FeedItemView, PrincipalView } from '$lib/types';
	import type { Snippet } from 'svelte';

	/**
	 * A card's history in one column, oldest first: what happened to it, and
	 * what people said about it, in the order it happened. Comments are bubbles;
	 * everything else is a single quiet line. The composer sits at the end,
	 * where the next thing will appear.
	 *
	 * The feed's own "commented" events are dropped: the comment itself is in
	 * the list, so the event would only say the same thing twice.
	 */
	let {
		feed,
		comments,
		principals,
		me,
		canWrite = true,
		context = 'card',
		onsubmit,
		ondelete,
		earlier
	}: {
		/** Newest first, as the API returns it; possibly truncated. */
		feed: FeedItemView[];
		comments: CommentView[];
		principals: Record<string, PrincipalView>;
		me: PrincipalView | null;
		canWrite?: boolean;
		context?: FeedContext;
		onsubmit: (body: string) => Promise<void>;
		ondelete?: (id: string) => Promise<void>;
		/** Rendered above the oldest entry when the feed was truncated. */
		earlier?: Snippet;
	} = $props();

	type Entry =
		| { kind: 'event'; at: string; key: string; item: FeedItemView }
		| { kind: 'comment'; at: string; key: string; comment: CommentView };

	const entries = $derived.by(() => {
		const list: Entry[] = [
			...feed
				.filter((item) => item.type !== 'comment.added')
				.map((item) => ({ kind: 'event' as const, at: item.createdAt, key: 'e' + item.id, item })),
			...comments.map((comment) => ({
				kind: 'comment' as const,
				at: comment.createdAt,
				key: 'c' + comment.id,
				comment
			}))
		];
		// ISO-8601 strings in UTC compare correctly as text. Array.sort is
		// stable, so same-instant entries keep the order built above.
		return list.sort((a, b) => (a.at < b.at ? -1 : a.at > b.at ? 1 : 0));
	});
</script>

<ol class="timeline">
	{#if earlier}<li class="earlier">{@render earlier()}</li>{/if}
	{#each entries as entry (entry.key)}
		{#if entry.kind === 'comment'}
			<li>
				<CommentItem
					comment={entry.comment}
					author={principals[entry.comment.authorId]}
					{me}
					{ondelete}
				/>
			</li>
		{:else}
			{@const phrase = describeActivity(entry.item, context)}
			{@const actor = principals[entry.item.actorId]}
			<li class="ev">
				<span class="mark" aria-hidden="true"><i></i></span>
				<span class="txt">
					<b>{actor?.displayName ?? 'Someone'}</b>
					{phrase.lead}
					{#if phrase.subject}
						{#if phrase.subject.href}
							<a href={phrase.subject.href}>{phrase.subject.label}</a>
						{:else}
							<span class="subj">{phrase.subject.label}</span>
						{/if}
					{/if}
					{#if phrase.tail}<span class="subj">{phrase.tail}</span>{/if}
				</span>
				<time datetime={isoInstant(entry.item.createdAt)}>{eventTime(entry.item.createdAt)}</time>
			</li>
		{/if}
	{:else}
		<li class="none">Nothing has happened here yet.</li>
	{/each}
</ol>

{#if me !== null && canWrite}
	<CommentComposer {me} {onsubmit} />
{/if}

<style>
	.timeline {
		list-style: none;
		margin: 0;
		padding: 0;
		display: flex;
		flex-direction: column;
	}
	.ev {
		display: flex;
		align-items: baseline;
		gap: 10px;
		padding: 6px 0;
		font-size: var(--text-base);
		color: var(--ink-3);
	}
	/* The mark is as wide as a comment's avatar, so event text and comment
	   bubbles start on the same line. */
	.mark {
		width: 26px;
		flex: 0 0 auto;
		display: flex;
		justify-content: center;
		align-self: center;
	}
	.mark i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
		background: var(--line-strong);
	}
	.txt {
		min-width: 0;
		flex: 1;
	}
	.txt b {
		font-weight: 500;
		color: var(--ink-2);
	}
	.txt .subj,
	.txt a {
		color: var(--ink-2);
	}
	.txt a {
		text-decoration: none;
	}
	.txt a:hover {
		color: var(--accent);
	}
	time {
		flex: 0 0 auto;
		font-size: var(--text-xs);
		color: var(--ink-3);
		white-space: nowrap;
	}
	.earlier {
		padding-left: 36px;
		margin-bottom: var(--space-1);
	}
	.none {
		padding: 6px 0 6px 36px;
		color: var(--ink-3);
	}
</style>
