<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Attachments from '$lib/components/Attachments.svelte';
	import DocEditor from '$lib/components/DocEditor.svelte';
	import Timeline from '$lib/components/Timeline.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import SaveState from '$lib/components/SaveState.svelte';
	import { initialSaveState } from '$lib/save-state';
	import type {
		AttachmentView,
		CommentView,
		DocView,
		FeedItemView,
		PrincipalView
	} from '$lib/types';
	import { untrack } from 'svelte';

	/**
	 * Everything below a card's title: its description, its files, and its
	 * history (activity and comments, in one timeline).
	 *
	 * Shared verbatim between the overlay opened from a board and the card's own
	 * URL. The two differ in chrome (a sheet versus a page) and in nothing else,
	 * which is the point — a deep link must not be a lesser version of the card.
	 */
	let {
		cardId,
		doc,
		attachments,
		comments,
		feed,
		feedHasMore = false,
		feedLimit = 30,
		principals,
		me,
		editable = true,
		refresh = invalidateAll
	}: {
		cardId: string;
		doc: DocView;
		attachments: AttachmentView[];
		comments: CommentView[];
		feed: FeedItemView[];
		/** Whether the feed was truncated at feedLimit — shows the deeper link. */
		feedHasMore?: boolean;
		feedLimit?: number;
		principals: Record<string, PrincipalView>;
		/** Null for an anonymous share-link visitor. */
		me: PrincipalView | null;
		editable?: boolean;
		/**
		 * Re-read the card after a mutation.
		 *
		 * Defaulting to `invalidateAll` is right at the card's own URL, where the
		 * card IS the page. The board's overlay must pass something else: it is
		 * shallow-routed, its data lives in `page.state`, and every navigation —
		 * `invalidateAll()` included — resets that state, which would unmount the
		 * overlay the moment you posted a comment.
		 */
		refresh?: () => Promise<void>;
	} = $props();

	// Seeded once, deliberately: from here on the editor owns this value and
	// publishes changes back through the binding.
	let save = $state(initialSaveState(untrack(() => doc.version)));
	let mode = $state<'rich' | 'markdown'>('rich');

	async function addComment(body: string) {
		const ok = await attempt(
			() => api.post(`/cards/${cardId}/comments`, { body }),
			'Could not post the comment'
		);
		if (ok) await refresh();
	}

	async function deleteComment(id: string) {
		const ok = await attempt(() => api.delete(`/comments/${id}`), 'Could not delete the comment');
		if (ok) await refresh();
	}
</script>

<!-- One quiet row above the description: the save state, and the switch to
     the raw markdown. No section title; the description is the card's body. -->
<div class="desc-bar">
	<SaveState state={save} />
	<button
		class="btn btn--sm btn--ghost btn--icon"
		aria-pressed={mode === 'markdown'}
		title="Edit as markdown"
		onclick={() => (mode = mode === 'markdown' ? 'rich' : 'markdown')}
	>
		<Icon name="code" label="Edit as markdown" />
	</button>
</div>

<!-- The card's description IS a document: same table, same editor, same
     renderer as a standalone doc. Only `kind` differs. -->
<!-- `attachTo` names the CARD, not this doc: a card description cannot hold
     attachments (the service refuses it), because they belong to the card and
     one card must not end up with two lists. So an image pasted into the
     description appears in the card's attachment list below. -->
<DocEditor
	{doc}
	{editable}
	{principals}
	attachTo={{ cardId }}
	bind:save
	bind:mode
	onattached={refresh}
	placeholder="Add a description. Markdown works as you type."
/>

<!-- Between the description and the timeline: files belong to the work, not to
     the discussion of it. -->
<div class="files-row">
	<Attachments
		{attachments}
		{principals}
		{me}
		canWrite={editable}
		endpoint="/cards/{cardId}/attachments"
		{refresh}
	/>
</div>

<h2 class="sectlabel tl-title">Activity</h2>
<Timeline
	{feed}
	{comments}
	{principals}
	{me}
	canWrite={editable}
	onsubmit={addComment}
	ondelete={deleteComment}
>
	{#snippet earlier()}
		{#if feedHasMore}
			<!-- A real navigation to the card's own page with a wider window; the
			     server rerenders — no cursor machinery in v1. -->
			<a
				class="btn btn--sm btn--ghost"
				href="{routes.card(cardId)}?feed={feedLimit + 50}"
				data-sveltekit-noscroll
			>
				Show earlier activity
			</a>
		{/if}
	{/snippet}
</Timeline>

<style>
	.desc-bar {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-2);
		height: var(--control-h-sm);
		margin-bottom: var(--space-1);
	}
	.files-row {
		margin-top: var(--space-6);
	}
	.tl-title {
		margin-top: var(--space-10);
	}
</style>
