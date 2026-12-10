<script lang="ts">
	import CommentComposer from '$lib/components/CommentComposer.svelte';
	import CommentItem from '$lib/components/CommentItem.svelte';
	import type { CommentView, PrincipalView } from '$lib/types';

	/**
	 * A comment thread with its composer: a document's discussion. (A card shows
	 * its comments inside its activity timeline instead; see Timeline.svelte.)
	 */
	let {
		comments,
		principals,
		me,
		canWrite = true,
		onsubmit,
		ondelete
	}: {
		comments: CommentView[];
		principals: Record<string, PrincipalView>;
		/** Null for an anonymous share-link visitor — no composer, no delete. */
		me: PrincipalView | null;
		/** Commenting is a write on the subject; readers see the thread only. */
		canWrite?: boolean;
		onsubmit: (body: string) => Promise<void>;
		ondelete?: (id: string) => Promise<void>;
	} = $props();
</script>

{#each comments as comment (comment.id)}
	<CommentItem {comment} author={principals[comment.authorId]} {me} {ondelete} />
{/each}

{#if me !== null && canWrite}
	<CommentComposer {me} {onsubmit} />
{/if}
