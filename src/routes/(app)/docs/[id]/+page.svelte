<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { page } from '$app/state';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import { publishHeight } from '$lib/actions/publish-height';
	import Attachments from '$lib/components/Attachments.svelte';
	import Comments from '$lib/components/Comments.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import DocEditor from '$lib/components/DocEditor.svelte';
	import Feed from '$lib/components/Feed.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import MdChip from '$lib/components/MdChip.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import SaveState from '$lib/components/SaveState.svelte';
	import VisibilityPicker from '$lib/components/VisibilityPicker.svelte';
	import { compactAge, eventTime, isoInstant } from '$lib/format';
	import { initialSaveState } from '$lib/save-state';
	import type { OutlineEntry } from '$lib/markdown/render';
	import { createSearcher, type SearchHit } from '$lib/search-client';
	import { untrack } from 'svelte';
	import type { Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let save = $state(initialSaveState(untrack(() => data.doc.version)));
	let mode = $state<'rich' | 'markdown'>('rich');
	// Writable derived: the input owns it while you type, and it re-seeds when
	// the server sends a different title.
	let title = $derived(data.doc.title ?? '');
	let showComments = $state(false);
	// Open by default when the document already HAS files — unlike comments,
	// whose absence is unremarkable, an attachment nobody can see until they
	// find a toggle may as well not be attached. `untrack` so a later upload
	// does not re-seed (and so closing the panel sticks).
	let showFiles = $state(untrack(() => data.attachments.length > 0));
	// A ?feed= in the URL means the reader was paging the history — the "Show
	// more" navigation must not close the section it lives in.
	let showHistory = $state(untrack(() => page.url.searchParams.has('feed')));
	let confirmDeleteOpen = $state(false);
	let activeHeading = $state<string | null>(null);
	/**
	 * The rail's headings.
	 *
	 * `data.outline` is the server's, computed from the last SAVED content — it
	 * renders the rail before hydration and is the fallback whenever the rich
	 * editor is not up. Once it is, the editor's own list wins: it is the same
	 * walk that stamps the ids these links point at, and it is current as of this
	 * keystroke rather than the last autosave.
	 */
	let liveOutline = $state<OutlineEntry[] | null>(null);
	const outline = $derived(liveOutline ?? data.outline);
	let menuOpen = $state(false);
	let allRevisions = $state(false);

	// --- linking, from the doc's side ------------------------------------
	let linkCardOpen = $state(false);
	let cardQuery = $state('');
	let cardHits = $state<SearchHit[]>([]);
	const cardSearcher = createSearcher((r) => (cardHits = r ? r.cards : []));
	const linkedIds = $derived(new Set(data.linkedCards.map((c) => c.id)));
	const linkableHits = $derived(cardHits.filter((hit) => !linkedIds.has(hit.id)));

	async function linkCard(cardId: string) {
		const ok = await attempt(
			() => api.put(`/cards/${cardId}/links/${data.doc.id}`),
			'Could not link the card'
		);
		if (!ok) return;
		linkCardOpen = false;
		cardQuery = '';
		cardHits = [];
		await invalidateAll();
	}

	async function unlinkCard(cardId: string) {
		const ok = await attempt(
			() => api.delete(`/cards/${cardId}/links/${data.doc.id}`),
			'Could not unlink the card'
		);
		if (ok) await invalidateAll();
	}

	// Three, because a revision row is inert today — it states that a version
	// happened and who saved it, and there is nothing to click through to. Rail
	// space is contested (the outline gives way to these rows, by design), so a
	// section that only says "this document is being worked on" earns a glance,
	// not a screen. Raise it when a row leads somewhere.
	//
	// The rest are one click away, and the whole list still ships with the page:
	// they are four small columns each, and a second round trip to read them
	// would cost more than sending them did.
	const shownRevisions = $derived(allRevisions ? data.revisions : data.revisions.slice(0, 3));

	/**
	 * The title saves through the same versioned endpoint as the body, at the
	 * version the editor currently holds. Doing it any other way would give the
	 * document two independent write paths and one shared version counter.
	 */
	async function renameDoc() {
		if (!data.canWrite) return;
		const next = title.trim();
		if (!next || next === data.doc.title) {
			title = data.doc.title ?? '';
			return;
		}
		const ok = await attempt(
			() =>
				api.put(`/docs/${data.doc.id}`, {
					baseVersion: save.version,
					content: data.doc.content,
					title: next
				}),
			'Could not rename the document'
		);
		if (ok) await invalidateAll();
		else title = data.doc.title ?? '';
	}

	async function setVisibility(visibility: Visibility) {
		if (visibility === data.doc.visibility) return;
		const ok = await attempt(
			() => api.patch(`/docs/${data.doc.id}`, { visibility }),
			'Could not change the visibility'
		);
		if (ok) await invalidateAll();
	}

	async function deleteDoc() {
		const ok = await attempt(
			() => api.delete(`/docs/${data.doc.id}`),
			'Could not delete the document'
		);
		if (ok) await goto(routes.docs());
	}

	async function addComment(body: string) {
		const ok = await attempt(
			() => api.post(`/docs/${data.doc.id}/comments`, { body }),
			'Could not post the comment'
		);
		if (ok) await invalidateAll();
	}

	async function deleteComment(id: string) {
		const ok = await attempt(() => api.delete(`/comments/${id}`), 'Could not delete the comment');
		if (ok) await invalidateAll();
	}

	/**
	 * What the observer below actually depends on, instead of `outline` itself:
	 * the live outline is republished on every keystroke, and rebinding an
	 * IntersectionObserver over every heading that often would be real work for
	 * nothing. Typing body text leaves this string untouched.
	 */
	const outlineKey = $derived(outline.map((entry) => entry.id).join('\n'));

	/**
	 * Which outline entry to mark as current.
	 *
	 * An IntersectionObserver over the rendered headings, taking the topmost
	 * one that is on screen. Scroll listeners with getBoundingClientRect on
	 * every frame do the same job and cost a layout pass per frame.
	 */
	$effect(() => {
		const ids = outlineKey ? outlineKey.split('\n') : [];
		if (ids.length === 0) return;
		// A plain array, not a Set: this is a local accumulator inside one
		// effect, never reactive state, and the list is at most a few dozen.
		let visible: string[] = [];
		const observer = new IntersectionObserver(
			(entries) => {
				for (const entry of entries) {
					visible = visible.filter((id) => id !== entry.target.id);
					if (entry.isIntersecting) visible.push(entry.target.id);
				}
				activeHeading = ids.find((id) => visible.includes(id)) ?? activeHeading;
			},
			{ rootMargin: '-110px 0px -70% 0px' }
		);
		for (const id of ids) {
			const el = document.getElementById(id);
			if (el) observer.observe(el);
		}
		return () => observer.disconnect();
	});
</script>

<svelte:head><title>{data.doc.title ?? 'Untitled'} — hashboard</title></svelte:head>

<!-- The docbar is sticky and wraps to a second row at some widths, so the aside
     below it pins against its MEASURED height, never a written-down one. -->
<div class="docbar" use:publishHeight={'--docbar-h'}>
	<input
		class="doctitle"
		bind:value={title}
		readonly={!data.canWrite}
		onblur={renameDoc}
		onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
		aria-label="Document title"
		size="46"
	/>

	<SaveState state={save} />

	<span class="sp"></span>

	<!-- The design's presence indicator ("claude is editing") would need a live
	     channel this architecture deliberately does not have. The 409 banner is
	     the half that actually protects the work, and it is built. -->

	<VisibilityPicker
		visibility={data.doc.visibility ?? 'private'}
		canAdminister={data.canAdminister}
		onchange={setVisibility}
		resourcePath="/docs/{data.doc.id}"
	/>
	<MdChip path="/docs/{data.doc.id}" />

	<button
		class="btn btn--sm btn--ghost"
		aria-pressed={mode === 'markdown'}
		title="View and edit the raw markdown"
		onclick={() => (mode = mode === 'markdown' ? 'rich' : 'markdown')}
	>
		<Icon name="code" /> Markdown
	</button>

	<button class="btn btn--sm btn--ghost" onclick={() => (showHistory = !showHistory)}>
		<Icon name="history" /> History
	</button>
	<button class="btn btn--sm btn--ghost" onclick={() => (showFiles = !showFiles)}>
		<Icon name="clip" />
		{data.attachments.length}
	</button>
	<button class="btn btn--sm btn--ghost" onclick={() => (showComments = !showComments)}>
		<Icon name="comment" />
		{data.comments.length}
	</button>

	{#if data.canAdminister}
		<Menu bind:open={menuOpen} align="right">
			{#snippet trigger({ toggle })}
				<button class="btn btn--sm btn--ghost" onclick={toggle}>
					<Icon name="more" label="Document actions" />
				</button>
			{/snippet}
			{#snippet children({ close })}
				<button
					class="danger"
					onclick={() => {
						close();
						confirmDeleteOpen = true;
					}}
				>
					<Icon name="trash" /> Delete document
				</button>
			{/snippet}
		</Menu>
	{/if}
</div>

<div class="docwrap">
	<div class="editor">
		<DocEditor
			doc={data.doc}
			editable={data.canWrite}
			principals={data.principals}
			attachTo={{ docId: data.doc.id }}
			bind:save
			bind:mode
			onattached={() => {
				// Reveal the panel too — a file pasted into the prose should show up
				// in the list, not only as an embed in the text.
				showFiles = true;
				invalidateAll();
			}}
			onoutline={(entries) => (liveOutline = entries)}
			placeholder="Start writing. Markdown works as you type — `# `, `- `, `- [ ] `, ``` for code."
		/>

		{#if showFiles}
			<section style="margin-top:var(--space-12)">
				<div class="sectlabel">
					Attachments
					{#if data.attachments.length}
						<span class="tag-mono" style="margin-left:6px">{data.attachments.length}</span>
					{/if}
				</div>
				<Attachments
					attachments={data.attachments}
					principals={data.principals}
					me={data.me}
					canWrite={data.canWrite}
					endpoint="/docs/{data.doc.id}/attachments"
					refresh={invalidateAll}
				/>
			</section>
		{/if}

		{#if showComments}
			<section style="margin-top:var(--space-12)">
				<div class="sectlabel">
					Comments
					{#if data.comments.length}
						<span class="tag-mono" style="margin-left:6px">{data.comments.length}</span>
					{/if}
				</div>
				<Comments
					comments={data.comments}
					principals={data.principals}
					me={data.me}
					canWrite={data.canWrite}
					onsubmit={addComment}
					ondelete={deleteComment}
				/>
			</section>
		{/if}

		{#if showHistory}
			<section style="margin-top:var(--space-12)">
				<div class="sectlabel">Activity</div>
				<Feed
					items={data.feed}
					principals={data.principals}
					meId={data.me?.id ?? null}
					context="doc"
				/>
				{#if data.feedHasMore}
					<a
						class="btn btn--sm btn--ghost"
						style="margin-top:var(--space-2);margin-left:-8px"
						href="{routes.doc(data.doc.id)}?feed={data.feedLimit + 50}"
						data-sveltekit-noscroll
					>
						Show more
					</a>
				{/if}
			</section>
		{/if}
	</div>

	<aside>
		<!-- The outline links to rendered heading ids, which don't exist while
		     the source view is up — so it hides rather than dangles. -->
		{#if outline.length && mode === 'rich'}
			<div class="sectlabel">On this page</div>
			<nav class="outline">
				{#each outline as entry (entry.id)}
					<a
						href="#{entry.id}"
						class:lv2={entry.level >= 2}
						aria-current={activeHeading === entry.id ? 'true' : undefined}
					>
						{entry.text}
					</a>
				{/each}
			</nav>
		{/if}

		<!-- The three renditions of one URL, stated where a human can see them.
		     This is the agent-native contract made visible. -->
		<div class="sectlabel" style="margin-top:var(--space-8)">Renditions</div>
		<div>
			<div class="rend is-here"><b>text/html</b> · you are here</div>
			<!-- rel="external" because this is NOT a page route: the markdown
			     rendition is served by the hooks gate, so the client router must
			     not try to navigate to it. -->
			<a class="rend" href="{routes.doc(data.doc.id)}.md" rel="external">
				<b>text/markdown</b> · .md
			</a>
			<div class="rend"><b>application/json</b> · Accept</div>
		</div>

		<div class="sectlabel" style="margin-top:var(--space-8)">Linked cards</div>
		<nav class="backlinks">
			{#each data.linkedCards as linked (linked.id)}
				<div class="bl">
					<a href={routes.card(linked.id)}>
						<Icon name="board" />
						<span class="nm">{linked.title}</span>
					</a>
					{#if data.canWrite && data.me}
						<button
							class="btn btn--sm btn--ghost"
							title="Unlink from {linked.title}"
							onclick={() => unlinkCard(linked.id)}
						>
							<Icon name="x" label="Unlink from {linked.title}" />
						</button>
					{/if}
				</div>
			{/each}
		</nav>
		{#if data.canWrite && data.me}
			<!-- Same relation as CardMeta's "Documents" section, driven from this
			     side: search-picked because there is no lean list-all-cards read.
			     Signed-in only: search and the link endpoints are session surfaces. -->
			<Menu bind:open={linkCardOpen}>
				{#snippet trigger({ toggle })}
					<button class="btn btn--sm btn--ghost" style="margin-left:-8px" onclick={toggle}>
						<Icon name="plus" /> Link a card
					</button>
				{/snippet}
				<div class="menu-label">Link a card</div>
				<input
					class="input"
					style="margin:0 var(--space-2) var(--space-1);width:calc(100% - 2 * var(--space-2))"
					placeholder="Search cards…"
					bind:value={cardQuery}
					oninput={() => cardSearcher(cardQuery)}
					aria-label="Search cards to link"
				/>
				{#each linkableHits as hit (hit.id)}
					<button onclick={() => linkCard(hit.id)}>
						<Icon name="board" />
						{hit.title}
					</button>
				{:else}
					{#if cardQuery.trim().length >= 2}
						<span class="menu-label">No matching cards</span>
					{/if}
				{/each}
			</Menu>
		{/if}

		<div class="sectlabel" style="margin-top:var(--space-8)">Revisions</div>
		<div class="revs">
			{#each shownRevisions as revision (revision.version)}
				<div class="rev" class:rev--now={revision.version === data.doc.version}>
					<span class="v">v{revision.version}</span>
					<span class="nm">{data.principals[revision.authorId]?.displayName ?? 'unknown'}</span>
					<time class="when" datetime={isoInstant(revision.createdAt)}>
						{eventTime(revision.createdAt)}
					</time>
				</div>
			{:else}
				<p style="font-size:var(--text-sm);color:var(--ink-3)">
					No revisions yet — the first save creates one.
				</p>
			{/each}
		</div>
		{#if data.revisionTotal > shownRevisions.length}
			<button
				class="btn btn--sm btn--ghost"
				style="margin-top:var(--space-2);margin-left:-8px"
				onclick={() => (allRevisions = true)}
			>
				All {data.revisionTotal} revisions
			</button>
		{/if}

		<div class="sectlabel" style="margin-top:var(--space-8)">Updated</div>
		<div class="val val--mono" style="font-size:var(--text-xs);color:var(--ink-2)">
			{compactAge(data.doc.updatedAt)} by {data.principals[data.doc.updatedBy]?.displayName ??
				'unknown'}
		</div>
	</aside>
</div>

<Dialog bind:open={confirmDeleteOpen} title="Delete document">
	<p style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty">
		This permanently deletes <b>{data.doc.title ?? 'Untitled'}</b> and its whole revision history. There
		is no undo — documents have no archive.
	</p>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (confirmDeleteOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--danger"
			onclick={() => {
				confirmDeleteOpen = false;
				deleteDoc();
			}}
		>
			<Icon name="trash" /> Delete document
		</button>
	{/snippet}
</Dialog>

<style>
	/* From the document mockup's own <style> block. */
	.rend {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: 5px 0;
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
		text-decoration: none;
	}
	.rend b {
		color: var(--ink-2);
		font-weight: 400;
	}
	.rend.is-here,
	.rend.is-here b {
		color: var(--accent);
	}
	a.rend:hover,
	a.rend:hover b {
		color: var(--accent);
	}

	.backlinks {
		display: flex;
		flex-direction: column;
		gap: var(--space-1);
	}
	.backlinks .bl {
		display: flex;
		align-items: center;
		gap: var(--space-1);
	}
	.backlinks a {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		flex: 1;
		min-width: 0;
		font-size: var(--text-sm);
		color: var(--ink-2);
		text-decoration: none;
	}
	.backlinks a:hover {
		color: var(--accent);
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.backlinks :global(svg) {
		width: 14px;
		height: 14px;
		flex: 0 0 auto;
	}
	.backlinks .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	@media (max-width: 1000px) {
		.docwrap {
			grid-template-columns: 1fr;
			padding: var(--space-5);
			gap: var(--space-6);
		}
	}
</style>
