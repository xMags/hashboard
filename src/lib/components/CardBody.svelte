<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Attachments from '$lib/components/Attachments.svelte';
	import Comments from '$lib/components/Comments.svelte';
	import DocEditor from '$lib/components/DocEditor.svelte';
	import Feed from '$lib/components/Feed.svelte';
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
	 * Everything below a card's title: its description, its comments, its
	 * activity.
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

<div class="sectlabel" style="display:flex;align-items:center;gap:var(--space-2)">
	Description
	<span
		class="tag-mono"
		title="Doc version — agents round-trip this into PUT /api/v1/docs/:id as baseVersion"
	>
		v{save.version}
	</span>
	<span class="sp"></span>
	<button
		class="btn btn--sm btn--ghost"
		aria-pressed={mode === 'markdown'}
		title="View and edit the raw markdown"
		onclick={() => (mode = mode === 'markdown' ? 'rich' : 'markdown')}
	>
		<Icon name="code" label="View and edit the raw markdown" />
	</button>
	<SaveState state={save} />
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
	placeholder="Describe this card. Markdown works as you type — try `## ` or `- [ ] `."
/>

<!-- Between the description and the comments, matching where the files sit in
     the story of a card: they belong to the work, not to the discussion of it. -->
<div class="sectlabel" style="margin-top:var(--space-8)">
	Attachments
	{#if attachments.length}
		<span class="tag-mono" style="margin-left:6px">{attachments.length}</span>
	{/if}
</div>

<Attachments
	{attachments}
	{principals}
	{me}
	canWrite={editable}
	endpoint="/cards/{cardId}/attachments"
	{refresh}
/>

<div class="sectlabel" style="margin-top:var(--space-8)">
	Comments
	{#if comments.length}<span class="tag-mono" style="margin-left:6px">{comments.length}</span>{/if}
</div>

<Comments
	{comments}
	{principals}
	{me}
	canWrite={editable}
	onsubmit={addComment}
	ondelete={deleteComment}
/>

<div class="sectlabel" style="margin-top:var(--space-8)">Activity</div>
<Feed items={feed} {principals} meId={me?.id ?? null} context="card" />
{#if feedHasMore}
	<!-- A real navigation to the card's own page with a wider window; the
	     server rerenders — no cursor machinery in v1. -->
	<a
		class="btn btn--sm btn--ghost"
		style="margin-top:var(--space-2);margin-left:-8px"
		href="{routes.card(cardId)}?feed={feedLimit + 50}"
		data-sveltekit-noscroll
	>
		Show more
	</a>
{/if}
