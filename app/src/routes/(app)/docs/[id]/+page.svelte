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
	import Menu from '$lib/components/Menu.svelte';
	import SaveState from '$lib/components/SaveState.svelte';
	import ShareMenu from '$lib/components/ShareMenu.svelte';
	import { eventTime, isoInstant, timeAgo } from '$lib/format';
	import { initialSaveState } from '$lib/save-state';
	import type { OutlineEntry } from '$lib/markdown/render';
	import { createSearcher, type SearchHit } from '$lib/search-client';
	import { tick, untrack } from 'svelte';
	import type { Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let save = $state(initialSaveState(untrack(() => data.doc.version)));
	let mode = $state<'rich' | 'markdown'>('rich');
	// Writable derived: the input owns it while you type, and it re-seeds when
	// the server sends a different title.
	let title = $derived(data.doc.title ?? '');
	let showComments = $state(false);
	// Open by default when the document already HAS files: unlike comments,
	// whose absence is unremarkable, an attachment nobody can see until they
	// find a toggle may as well not be attached. `untrack` so a later upload
	// does not re-seed (and so closing the panel sticks).
	let showFiles = $state(untrack(() => data.attachments.length > 0));
	// A ?feed= in the URL means the reader was paging the history; the "Show
	// more" navigation must not close the section it lives in.
	let showHistory = $state(untrack(() => page.url.searchParams.has('feed')));
	let confirmDeleteOpen = $state(false);
	let activeHeading = $state<string | null>(null);
	/**
	 * The rail's headings.
	 *
	 * `data.outline` is the server's, computed from the last SAVED content; it
	 * renders the rail before hydration and is the fallback whenever the rich
	 * editor is not up. Once it is, the editor's own list wins: it is the same
	 * walk that stamps the ids these links point at, and it is current as of this
	 * keystroke rather than the last autosave.
	 */
	let liveOutline = $state<OutlineEntry[] | null>(null);
	const outline = $derived(liveOutline ?? data.outline);
	/**
	 * How far to indent an entry: steps below the document's shallowest
	 * heading, capped at two. Relative, not the raw level, because a document
	 * whose top headings are `##` should not start every entry one step in.
	 */
	const outlineTop = $derived(Math.min(...outline.map((entry) => entry.level)));
	const outlineDepth = (level: number) => Math.min(level - outlineTop, 2);
	let menuOpen = $state(false);

	// --- the panels under the document -------------------------------------
	type Panel = 'files' | 'comments' | 'history';
	let filesSection = $state<HTMLElement | null>(null);
	let commentsSection = $state<HTMLElement | null>(null);
	let historySection = $state<HTMLElement | null>(null);

	/** The phone menu's entries, in the order the wide bar shows them. */
	const PANELS: {
		key: Panel;
		label: string;
		icon: 'history' | 'clip' | 'comment';
		count: (d: typeof data) => number;
	}[] = [
		{ key: 'history', label: 'History', icon: 'history', count: () => 0 },
		{ key: 'files', label: 'Files', icon: 'clip', count: (d) => d.attachments.length },
		{ key: 'comments', label: 'Comments', icon: 'comment', count: (d) => d.comments.length }
	];

	function isOpen(panel: Panel): boolean {
		if (panel === 'files') return showFiles;
		if (panel === 'comments') return showComments;
		return showHistory;
	}

	/**
	 * Open or close a panel, and bring an opened one into view.
	 *
	 * The panels live under the document, so on anything longer than a screen
	 * the button used to look dead: the panel opened thousands of pixels below.
	 * Only on opening, and only from the buttons: a file pasted into the text
	 * also opens Files, and that must not yank the writer away from the caret.
	 */
	async function toggle(panel: Panel) {
		const next = !isOpen(panel);
		if (panel === 'files') showFiles = next;
		else if (panel === 'comments') showComments = next;
		else showHistory = next;
		if (!next) return;
		await tick();
		const section =
			panel === 'files' ? filesSection : panel === 'comments' ? commentsSection : historySection;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		section?.scrollIntoView({ behavior: reduced ? 'auto' : 'smooth', block: 'start' });
	}

	function toggleMarkdown() {
		mode = mode === 'markdown' ? 'rich' : 'markdown';
	}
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

	// Three, because a revision row is inert today: it states that a version
	// happened and who saved it, and there is nothing to click through to. Rail
	// space is contested (the outline gives way to these rows, by design), so a
	// section that only says "this document is being worked on" earns a glance,
	// not a screen. Raise it when a row leads somewhere.
	//
	// The rest are one click away, and the whole list still ships with the page:
	// they are four small columns each, and a second round trip to read them
	// would cost more than sending them did.
	const shownRevisions = $derived(allRevisions ? data.revisions : data.revisions.slice(0, 3));

	// The same reasoning for linked cards, at a higher count because a row here
	// does lead somewhere. A planning document can collect dozens of them, and
	// the rail gives that space up by squeezing the outline, the list a long
	// document needs most, down to a few entries.
	const LINKED_PREVIEW = 8;
	let allLinked = $state(false);
	const shownLinked = $derived(
		allLinked ? data.linkedCards : data.linkedCards.slice(0, LINKED_PREVIEW)
	);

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
	 * Which outline entry to mark as current: the section the reader is IN,
	 * meaning the last heading that has scrolled up past the reading line. The
	 * line is where a fragment jump puts a heading (its `scroll-margin-top`,
	 * just under the sticky bars), so clicking an entry marks that entry.
	 *
	 * This used to be "the topmost heading inside a band near the top", which
	 * kept the old entry whenever the band was empty: after a jump into the
	 * middle of a long section, or between two distant headings, the rail
	 * pointed somewhere the reader no longer was.
	 *
	 * Measured only when something can have changed, never per frame: an
	 * IntersectionObserver whose top edge IS the reading line fires as a
	 * heading crosses it, and `scrollend` covers a jump that carried headings
	 * past the line without any of them changing state on the way.
	 */
	$effect(() => {
		const ids = outlineKey ? outlineKey.split('\n') : [];
		if (ids.length === 0) return;
		const headings = ids
			.map((id) => document.getElementById(id))
			.filter((el): el is HTMLElement => el !== null);
		if (headings.length === 0) return;

		const readingLine = () => parseFloat(getComputedStyle(headings[0]).scrollMarginTop) + 8;
		const update = () => {
			const line = readingLine();
			// Headings are in document order, so the first one still below the
			// line ends the search.
			let current = headings[0].id;
			for (const heading of headings) {
				if (heading.getBoundingClientRect().top > line) break;
				current = heading.id;
			}
			activeHeading = current;
		};

		const observer = new IntersectionObserver(update, {
			rootMargin: `-${Math.round(readingLine())}px 0px 0px 0px`
		});
		for (const heading of headings) observer.observe(heading);
		addEventListener('scrollend', update);
		update();
		return () => {
			observer.disconnect();
			removeEventListener('scrollend', update);
		};
	});

	/**
	 * Keep the current entry in sight when the outline scrolls inside the rail.
	 *
	 * Moves the outline's own scroll position only, never the page's: an
	 * `scrollIntoView` would also scroll every ancestor, fighting the reader's
	 * own scrolling. Only when the entry is out of view, so an outline the reader
	 * is browsing stays where they put it until the document moves on. Below
	 * the two-column width the outline is not a scroller and this does nothing.
	 */
	let outlineNav = $state<HTMLElement | null>(null);
	$effect(() => {
		const nav = outlineNav;
		if (!activeHeading || !nav || nav.scrollHeight <= nav.clientHeight) return;
		const link = nav.querySelector<HTMLElement>('a[aria-current="true"]');
		if (!link) return;
		const navBox = nav.getBoundingClientRect();
		const linkBox = link.getBoundingClientRect();
		if (linkBox.top >= navBox.top && linkBox.bottom <= navBox.bottom) return;
		const reduced = matchMedia('(prefers-reduced-motion: reduce)').matches;
		nav.scrollTo({
			// A third of the way down, so the entries after it are visible too.
			top: nav.scrollTop + (linkBox.top - navBox.top) - nav.clientHeight / 3,
			behavior: reduced ? 'auto' : 'smooth'
		});
	});
</script>

<svelte:head><title>{data.doc.title ?? 'Untitled'} · hashboard</title></svelte:head>

<!-- The docbar is sticky and wraps to a second row at some widths, so the aside
     below it pins against its MEASURED height, never a written-down one. -->
<div class="docbar" use:publishHeight={'--docbar-h'}>
	<nav class="crumbs" aria-label="Breadcrumb">
		<a href={routes.docs()}>Documents</a>
		<span class="sep" aria-hidden="true">/</span>
		<b>{title || 'Untitled'}</b>
	</nav>

	<span class="sp"></span>

	<SaveState state={save} />

	<!-- On phones these four move into the ⋯ menu (below), so the bar stays one
	     row: the toggles are the least used things in it. -->
	<button
		class="btn btn--sm btn--ghost wideonly"
		aria-pressed={mode === 'markdown'}
		title="Edit as markdown"
		onclick={toggleMarkdown}
	>
		<Icon name="code" /> <span class="lbl">Markdown</span>
	</button>
	<button
		class="btn btn--sm btn--ghost wideonly"
		aria-pressed={showHistory}
		onclick={() => toggle('history')}
	>
		<Icon name="history" /> <span class="lbl">History</span>
	</button>
	<button
		class="btn btn--sm btn--ghost wideonly"
		aria-pressed={showFiles}
		title="Files"
		onclick={() => toggle('files')}
	>
		<Icon name="clip" label="Files" />
		{#if data.attachments.length}{data.attachments.length}{/if}
	</button>
	<button
		class="btn btn--sm btn--ghost wideonly"
		aria-pressed={showComments}
		title="Comments"
		onclick={() => toggle('comments')}
	>
		<Icon name="comment" label="Comments" />
		{#if data.comments.length}{data.comments.length}{/if}
	</button>

	<ShareMenu
		visibility={data.doc.visibility ?? 'private'}
		canAdminister={data.canAdminister}
		onchange={setVisibility}
		resourcePath="/docs/{data.doc.id}"
		note="Cards that link this document share it with everyone who can see them."
	/>

	<!-- Always there on phones, where it carries the panel toggles; on wider
	     screens only for someone who can delete the document. -->
	<span class="docmenu" class:phoneonly={!data.canAdminister}>
		<Menu bind:open={menuOpen} align="right">
			{#snippet trigger({ toggle: toggleMenu })}
				<button class="btn btn--sm btn--ghost btn--icon" onclick={toggleMenu}>
					<Icon name="more" label="Document actions" />
				</button>
			{/snippet}
			{#snippet children({ close })}
				<div class="phoneonly">
					{#each PANELS as panel (panel.key)}
						<button
							role="menuitemcheckbox"
							aria-checked={isOpen(panel.key)}
							onclick={() => {
								close();
								toggle(panel.key);
							}}
						>
							<Icon name={panel.icon} />
							{panel.label}{#if panel.count(data)}
								<span class="n">{panel.count(data)}</span>{/if}
							{#if isOpen(panel.key)}<Icon name="check" />{/if}
						</button>
					{/each}
					<button
						role="menuitemcheckbox"
						aria-checked={mode === 'markdown'}
						onclick={() => {
							close();
							toggleMarkdown();
						}}
					>
						<Icon name="code" /> Edit as markdown
						{#if mode === 'markdown'}<Icon name="check" />{/if}
					</button>
					{#if data.canAdminister}<hr />{/if}
				</div>
				{#if data.canAdminister}
					<button
						class="danger"
						onclick={() => {
							close();
							confirmDeleteOpen = true;
						}}
					>
						<Icon name="trash" /> Delete document
					</button>
				{/if}
			{/snippet}
		</Menu>
	</span>
</div>

<div class="docwrap">
	<div class="editor">
		<h1 class="doctitle-h">
			<span class="sr-only">{title || 'Untitled'}</span>
			<input
				class="doctitle"
				bind:value={title}
				readonly={!data.canWrite}
				onblur={renameDoc}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				placeholder="Untitled"
				aria-label="Document title"
			/>
		</h1>
		<p class="edited">
			Edited by {data.principals[data.doc.updatedBy]?.displayName ?? 'someone'}
			<time datetime={isoInstant(data.doc.updatedAt)}>{timeAgo(data.doc.updatedAt)}</time>
		</p>

		<DocEditor
			doc={data.doc}
			editable={data.canWrite}
			principals={data.principals}
			attachTo={{ docId: data.doc.id }}
			bind:save
			bind:mode
			onattached={() => {
				// Reveal the panel too: a file pasted into the prose should show up
				// in the list, not only as an embed in the text.
				showFiles = true;
				invalidateAll();
			}}
			onoutline={(entries) => (liveOutline = entries)}
			placeholder="Start writing. Markdown works as you type."
		/>

		{#if showFiles}
			<section class="extra" bind:this={filesSection}>
				<h2 class="sectlabel">Files</h2>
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
			<section class="extra" bind:this={commentsSection}>
				<h2 class="sectlabel">Comments</h2>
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
			<section class="extra history" bind:this={historySection}>
				<div>
					<h2 class="sectlabel">Versions</h2>
					<div class="revs">
						{#each shownRevisions as revision (revision.version)}
							<div class="rev" class:rev--now={revision.version === data.doc.version}>
								<span class="v">v{revision.version}</span>
								<span class="nm">
									{data.principals[revision.authorId]?.displayName ?? 'Someone'}
								</span>
								<time class="when" datetime={isoInstant(revision.createdAt)}>
									{eventTime(revision.createdAt)}
								</time>
							</div>
						{:else}
							<p class="quiet">No versions yet. The first save creates one.</p>
						{/each}
					</div>
					{#if data.revisionTotal > shownRevisions.length}
						<button class="btn btn--sm btn--ghost more" onclick={() => (allRevisions = true)}>
							Show all {data.revisionTotal}
						</button>
					{/if}
				</div>
				<div>
					<h2 class="sectlabel">Activity</h2>
					<Feed
						items={data.feed}
						principals={data.principals}
						meId={data.me?.id ?? null}
						context="doc"
					/>
					{#if data.feedHasMore}
						<a
							class="btn btn--sm btn--ghost more"
							href="{routes.doc(data.doc.id)}?feed={data.feedLimit + 50}"
							data-sveltekit-noscroll
						>
							Show earlier activity
						</a>
					{/if}
				</div>
			</section>
		{/if}
	</div>

	<aside>
		<!-- The outline links to rendered heading ids, which don't exist while
		     the source view is up, so it hides rather than dangles. -->
		{#if outline.length && mode === 'rich'}
			<h2 class="sectlabel">On this page</h2>
			<nav class="outline" aria-label="On this page" bind:this={outlineNav}>
				{#each outline as entry (entry.id)}
					<a
						href="#{entry.id}"
						class="d{outlineDepth(entry.level)}"
						aria-current={activeHeading === entry.id ? 'true' : undefined}
					>
						<span class="t">{entry.text}</span>
						{#if entry.tasks}
							<span
								class="count"
								title="{entry.tasks.done} of {entry.tasks.total} tasks done"
								aria-label="{entry.tasks.done} of {entry.tasks.total} tasks done"
								>{entry.tasks.done}/{entry.tasks.total}</span
							>
						{/if}
					</a>
				{/each}
			</nav>
		{/if}

		<h2 class="sectlabel" class:spaced={outline.length && mode === 'rich'}>Linked cards</h2>
		<nav class="backlinks" aria-label="Linked cards">
			{#each shownLinked as linked (linked.id)}
				<div class="bl">
					<a href={routes.card(linked.id)}>
						<i class="dot" aria-hidden="true"></i>
						<span class="nm">{linked.title}</span>
					</a>
					{#if data.canWrite && data.me}
						<button
							class="btn btn--sm btn--ghost btn--icon unlink"
							title="Unlink {linked.title}"
							onclick={() => unlinkCard(linked.id)}
						>
							<Icon name="x" label="Unlink {linked.title}" />
						</button>
					{/if}
				</div>
			{:else}
				<p class="quiet">No cards link here yet.</p>
			{/each}
		</nav>
		{#if data.linkedCards.length > shownLinked.length}
			<button class="btn btn--sm btn--ghost more" onclick={() => (allLinked = true)}>
				Show all {data.linkedCards.length}
			</button>
		{/if}
		{#if data.canWrite && data.me}
			<!-- Same relation as CardMeta's "Documents" row, driven from this side:
			     search-picked because there is no lean list-all-cards read.
			     Signed-in only: search and the link endpoints are session surfaces. -->
			<Menu bind:open={linkCardOpen}>
				{#snippet trigger({ toggle })}
					<button class="btn btn--sm btn--ghost addlink" onclick={toggle}>
						<Icon name="plus" /> Link a card
					</button>
				{/snippet}
				<div class="menu-label">Link a card</div>
				<input
					class="input"
					style="margin:0 var(--space-2) var(--space-1);width:calc(100% - 2 * var(--space-2))"
					placeholder="Search cards"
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
	</aside>
</div>

<Dialog bind:open={confirmDeleteOpen} title="Delete document">
	<p style="font-size:var(--text-sm);color:var(--ink-2);text-wrap:pretty">
		This permanently deletes <b>{data.doc.title ?? 'Untitled'}</b> and its whole revision history. There
		is no undo; documents have no archive.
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
	/* The rail's headings are quiet labels, not section titles. */
	aside .sectlabel {
		font: 500 var(--text-xs) / 1.2 var(--font-ui);
		color: var(--ink-3);
		margin-bottom: 10px;
	}
	/* The editor column is wide enough for a table to spread into; the page's
	   own furniture keeps the width it was drawn at. */
	.doctitle-h,
	.edited,
	.extra {
		max-width: 760px;
	}
	.doctitle-h {
		margin: 0;
	}
	.edited {
		margin: var(--space-1) 0 var(--space-6);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.extra {
		/* Opened panels are scrolled to; land below the sticky bars. */
		scroll-margin-top: calc(var(--topbar-h) + var(--docbar-h) + var(--space-4));
		margin-top: var(--space-12);
		padding-top: var(--space-6);
		border-top: 1px solid var(--line);
	}
	.history {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: var(--space-8);
	}
	.more {
		margin: var(--space-2) 0 0 -8px;
	}
	.quiet {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.spaced {
		margin-top: var(--space-8);
	}
	.dot {
		width: 8px;
		height: 8px;
		border-radius: 2px;
		background: var(--accent);
		flex: 0 0 auto;
	}
	.unlink {
		opacity: 0;
	}
	.bl:hover .unlink,
	.unlink:focus-visible {
		opacity: 1;
	}
	.addlink {
		margin: var(--space-2) 0 0 -8px;
	}
	.phoneonly {
		display: none;
	}
	/* The phone layout's width (the tab bar's). One row: no breadcrumb (the
	   tab bar is the way back and the title is right below), and the panel
	   toggles move into the ⋯ menu. */
	@media (max-width: 800px) {
		.docbar .crumbs,
		.docbar .wideonly {
			display: none;
		}
		.phoneonly {
			display: revert;
		}
		.docmenu.phoneonly {
			display: inline-flex;
		}
		.n {
			margin-left: auto;
			color: var(--ink-3);
		}
	}
	@media (max-width: 720px) {
		.docbar .lbl {
			display: none;
		}
		.history {
			grid-template-columns: 1fr;
		}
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
		padding: 4px 0;
		font-size: var(--text-base);
		color: var(--ink);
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
