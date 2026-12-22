<script lang="ts">
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import Prose from '$lib/components/Prose.svelte';
	import { eventTime, isoInstant } from '$lib/format';
	import type { CommentView, PrincipalView } from '$lib/types';

	/**
	 * One comment: the author's avatar beside a bubble holding their name, the
	 * time and the body, rendered as markdown.
	 *
	 * An agent's comment is rendered by the same rule as a human's; the avatar's
	 * shape and the word "Agent" beside the name are the entire difference.
	 */
	let {
		comment,
		author,
		me,
		ondelete
	}: {
		comment: CommentView;
		author: PrincipalView | undefined;
		me: PrincipalView | null;
		ondelete?: (id: string) => Promise<void>;
	} = $props();

	let confirmingDelete = $state(false);

	const mine = $derived(me !== null && author?.id === me.id);
</script>

<div class="cmt">
	{#if author}<Principal principal={author} large me={mine} />{/if}
	<div>
		<div class="who">
			<span class="nm">{author?.displayName ?? 'Someone'}</span>
			{#if author?.kind === 'agent'}<span class="kind">Agent</span>{/if}
			<time class="when" datetime={isoInstant(comment.createdAt)}>
				{eventTime(comment.createdAt)}
			</time>
			{#if ondelete && mine}
				<button
					class="btn btn--sm btn--icon btn--danger-ghost del"
					onclick={() => (confirmingDelete = true)}
				>
					<Icon name="trash" label="Delete comment" />
				</button>
			{/if}
		</div>
		<div class="body"><Prose content={comment.body} compact /></div>
	</div>
</div>

<ConfirmDialog
	bind:open={confirmingDelete}
	title="Delete comment"
	onconfirm={() => ondelete?.(comment.id)}
>
	Your comment from {eventTime(comment.createdAt)} is deleted for everyone. This can't be undone.
</ConfirmDialog>

<style>
	.kind {
		font-size: var(--text-xs);
		color: var(--ink-3);
	}
	/* Present but quiet until the comment is hovered or the button focused:
	   a delete control on every comment would shout over the conversation. */
	.del {
		margin: -6px -8px -6px auto;
		opacity: 0;
		transition: opacity var(--motion-ui) var(--ease);
	}
	.cmt:hover .del,
	.del:focus-visible {
		opacity: 1;
	}
	@media (hover: none) {
		.del {
			opacity: 1;
		}
	}
</style>
