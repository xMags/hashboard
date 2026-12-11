<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { fitViewport } from '$lib/actions/fit-viewport';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Feed from '$lib/components/Feed.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import PlaceCardDialog from '$lib/components/PlaceCardDialog.svelte';
	import PrincipalSet from '$lib/components/PrincipalSet.svelte';
	import { compactAge, dueLabel, dueState, isoInstant, type DueState } from '$lib/format';
	import type { Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newBoardOpen = $state(false);
	let newDocOpen = $state(false);
	let newCardOpen = $state(false);
	let boardName = $state('');
	let boardDescription = $state('');
	let docTitle = $state('');
	let docVisibility = $state<Visibility>('private');

	const VIS_OPTIONS: Array<{ value: Visibility; label: string }> = [
		{ value: 'private', label: 'Private' },
		{ value: 'link-read', label: 'Link can view' },
		{ value: 'link-write', label: 'Link can edit' },
		{ value: 'public', label: 'Public' }
	];
	let cardTitle = $state('');
	let busy = $state(false);
	let placeOpen = $state(false);
	let placeCardId = $state<string | null>(null);

	const DUE_ORDER: Record<DueState, number> = { overdue: 0, soon: 1, later: 2, none: 3 };
	const myWork = $derived(
		[...data.myWork].sort((a, b) => {
			const byUrgency = DUE_ORDER[dueState(a.dueAt)] - DUE_ORDER[dueState(b.dueAt)];
			if (byUrgency !== 0) return byUrgency;
			return (a.dueAt ?? '~').localeCompare(b.dueAt ?? '~');
		})
	);

	let showArchived = $state(false);

	/** Due within the next seven days, or already late: what "this week" means here. */
	const WEEK = 7 * 24 * 60 * 60 * 1000;
	const dueThisWeek = $derived(
		data.myWork.filter((c) => c.dueAt && new Date(c.dueAt).getTime() - Date.now() < WEEK).length
	);

	/** Where a card lives, in words: its board, or the inbox. */
	const whereLabel = (boardId: string | null) =>
		boardId ? (data.rail?.boards.find((b) => b.id === boardId)?.name ?? 'Board') : 'Inbox';

	async function restore(kind: 'boards' | 'cards', id: string) {
		const ok = await attempt(() => api.post(`/${kind}/${id}/unarchive`), 'Could not restore it');
		if (ok) await invalidateAll();
	}

	/** Bar heights for the four-column board preview, normalised to the tallest. */
	async function createBoard() {
		if (!boardName.trim() || busy) return;
		busy = true;
		let created: { id: string } | null = null;
		await attempt(async () => {
			created = await api.post<{ id: string }>('/boards', {
				name: boardName.trim(),
				description: boardDescription.trim() || undefined
			});
		}, 'Could not create the board');
		busy = false;
		if (!created) return;
		newBoardOpen = false;
		boardName = '';
		boardDescription = '';
		// `invalidateAll`, because a plain goto re-runs the PAGE's load and not
		// the LAYOUT's, and the rail is layout data. Without it you land on the
		// board you just made while the sidebar still reads "No boards yet".
		await goto(routes.board((created as { id: string }).id), { invalidateAll: true });
	}

	async function createDoc() {
		if (!docTitle.trim() || busy) return;
		busy = true;
		let created: { id: string } | null = null;
		await attempt(async () => {
			created = await api.post<{ id: string }>('/docs', {
				title: docTitle.trim(),
				visibility: docVisibility
			});
		}, 'Could not create the document');
		busy = false;
		if (!created) return;
		newDocOpen = false;
		docTitle = '';
		docVisibility = 'private';
		// Same reason as createBoard: the rail's document count is layout data.
		await goto(routes.doc((created as { id: string }).id), { invalidateAll: true });
	}

	async function createCard() {
		if (!cardTitle.trim() || busy) return;
		busy = true;
		// No columnId: a card created here is loose and lands in the inbox,
		// which is exactly what this section is for.
		const ok = await attempt(
			() => api.post('/cards', { title: cardTitle.trim() }),
			'Could not create the card'
		);
		busy = false;
		if (!ok) return;
		newCardOpen = false;
		cardTitle = '';
		await invalidateAll();
	}
</script>

<svelte:head><title>Home · hashboard</title></svelte:head>

<div class="page page--wide">
	<div class="page-hd">
		<div><h1>Home</h1></div>
		<span class="sp"></span>
		<button class="btn" onclick={() => (newDocOpen = true)}>
			<Icon name="doc" /> New document
		</button>
		<button class="btn btn--primary" onclick={() => (newBoardOpen = true)}>
			<Icon name="plus" /> New board
		</button>
	</div>

	{#if data.boardCount === 0}
		<div class="panel welcome">
			<Empty heading="Start with a board">
				A board holds the cards for one project. Make one, then add columns and cards to it.
				{#snippet action()}
					<button class="btn btn--primary" onclick={() => (newBoardOpen = true)}>
						<Icon name="plus" /> New board
					</button>
				{/snippet}
			</Empty>
		</div>
	{/if}

	<!-- Every figure here is something this page already loads; nothing is
	     estimated or invented to fill a slot. -->
	<div class="summary">
		<div><span class="k">Assigned to you</span><span class="n">{data.myWork.length}</span></div>
		<div><span class="k">Due this week</span><span class="n">{dueThisWeek}</span></div>
		<div><span class="k">In your inbox</span><span class="n">{data.inbox.length}</span></div>
		<div><span class="k">With agents</span><span class="n">{data.agentCardCount}</span></div>
	</div>

	<div class="split">
		<div class="stack">
			{#if myWork.length}
				<section class="panel">
					<div class="panel-hd"><h2>Assigned to you</h2></div>
					<div class="rows">
						{#each myWork as card (card.id)}
							{@const due = dueState(card.dueAt)}
							<a class="row" href={routes.card(card.id)}>
								<span class="nm">{card.title}</span>
								<span class="where">{whereLabel(card.boardId)}</span>
								<span
									class="when"
									class:due--soon={due === 'soon'}
									class:due--over={due === 'overdue'}
								>
									{card.dueAt ? dueLabel(card.dueAt) : ''}
								</span>
							</a>
						{/each}
					</div>
				</section>
			{/if}

			<section class="panel">
				<div class="panel-hd">
					<h2>Inbox</h2>
					<span class="sp"></span>
					<button class="btn btn--sm btn--ghost" onclick={() => (newCardOpen = true)}>
						<Icon name="plus" /> New card
					</button>
				</div>
				{#if data.inbox.length}
					<div class="rows">
						{#each data.inbox as card (card.id)}
							<!-- A button cannot nest inside an anchor, so the row is a div
							     whose link stretches over it; the action sits above. -->
							<div class="row" style="position:relative">
								<a class="rowlink" href={routes.card(card.id)}>
									<span class="nm">{card.title}</span>
								</a>
								{#if card.labelIds.length && data.labels[card.labelIds[0]]}
									<LabelChip label={data.labels[card.labelIds[0]]} />
								{/if}
								<PrincipalSet
									principals={card.assigneeIds.flatMap((id) =>
										data.principals[id] ? [data.principals[id]] : []
									)}
									meId={data.me?.id ?? null}
								/>
								<time class="when" datetime={isoInstant(card.createdAt)}>
									{compactAge(card.createdAt)}
								</time>
								<button
									class="btn btn--sm btn--ghost btn--icon place"
									title="Place on a board"
									onclick={() => {
										placeCardId = card.id;
										placeOpen = true;
									}}
								>
									<Icon name="board" label="Place on a board" />
								</button>
							</div>
						{/each}
					</div>
				{:else}
					<p class="quiet">
						Nothing waiting. Cards created without a board land here until you place them.
					</p>
				{/if}
			</section>

			<section class="panel">
				<div class="panel-hd">
					<h2>Recent documents</h2>
					<span class="sp"></span>
					<a class="link" href={routes.docs()}>All documents</a>
				</div>
				{#if data.docs.length}
					<div class="rows">
						{#each data.docs as doc (doc.id)}
							<a class="row" href={routes.doc(doc.id)}>
								<Icon name="doc" />
								<span class="nm">{doc.title ?? 'Untitled'}</span>
								{#if doc.visibility === 'public'}
									<Icon name="globe" label="Public" />
								{:else if doc.visibility === 'link-read' || doc.visibility === 'link-write'}
									<Icon name="link" label="Shared by link" />
								{/if}
								<time class="when" datetime={isoInstant(doc.updatedAt)}>
									{compactAge(doc.updatedAt)}
								</time>
							</a>
						{/each}
					</div>
				{:else}
					<p class="quiet">
						No documents yet. Documents hold what isn't a task: specs, notes, runbooks.
					</p>
				{/if}
			</section>

			{#if data.archivedBoards.length || data.archivedLoose.length}
				<section class="panel">
					<div class="panel-hd">
						<h2>Archived</h2>
						<span class="count">{data.archivedBoards.length + data.archivedLoose.length}</span>
						<span class="sp"></span>
						<button class="btn btn--sm btn--ghost" onclick={() => (showArchived = !showArchived)}>
							{showArchived ? 'Hide' : 'Show'}
						</button>
					</div>
					{#if showArchived}
						<div class="rows">
							{#each data.archivedBoards as board (board.id)}
								<div class="row" style="cursor:default">
									<Icon name="board" />
									<span class="nm">{board.name}</span>
									<span class="where">Board</span>
									<button
										class="btn btn--sm btn--ghost"
										onclick={() => restore('boards', board.id)}
									>
										Restore
									</button>
								</div>
							{/each}
							{#each data.archivedLoose as card (card.id)}
								<div class="row" style="cursor:default">
									<Icon name="inbox" />
									<span class="nm">{card.title}</span>
									<span class="where">Card</span>
									<button class="btn btn--sm btn--ghost" onclick={() => restore('cards', card.id)}>
										Restore
									</button>
								</div>
							{/each}
						</div>
					{/if}
				</section>
			{/if}
		</div>

		<section class="panel activity" use:fitViewport>
			<div class="panel-hd"><h2>Activity</h2></div>
			<div class="activity-body">
				{#if data.feed.length}
					<Feed items={data.feed} principals={data.principals} meId={data.me?.id ?? null} />
				{:else}
					<p class="quiet">Nothing has happened yet.</p>
				{/if}
			</div>
			{#if data.feedHasMore}
				<div class="activity-ft">
					<a
						class="btn btn--sm btn--ghost more"
						href="{routes.overview()}?activity={data.feedLimit + 20}"
						data-sveltekit-noscroll
						data-sveltekit-replacestate
					>
						Load more
					</a>
				</div>
			{/if}
		</section>
	</div>
</div>

<!-- dialogs ------------------------------------------------------------- -->
<Dialog bind:open={newBoardOpen} title="New board" onsubmit={createBoard}>
	<div class="field">
		<label for="board-name">Name</label>
		<input
			class="input"
			id="board-name"
			bind:value={boardName}
			data-autofocus
			placeholder="hashboard v1"
		/>
	</div>
	<div class="field">
		<label for="board-desc">Description</label>
		<input
			class="input"
			id="board-desc"
			bind:value={boardDescription}
			placeholder="What has to be true before this ships"
		/>
		<span class="hint">Optional. Shown on the board card and in the markdown rendition.</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newBoardOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={!boardName.trim() || busy}
			onclick={createBoard}
		>
			Create board
		</button>
	{/snippet}
</Dialog>

<Dialog bind:open={newDocOpen} title="New document" onsubmit={createDoc}>
	<div class="field">
		<label for="doc-title">Title</label>
		<input
			class="input"
			id="doc-title"
			bind:value={docTitle}
			data-autofocus
			placeholder="Rendition contract"
		/>
	</div>
	<div class="field">
		<span id="ov-doc-vis-label">Visibility</span>
		<div
			class="seg"
			style="align-self:flex-start;border-radius:var(--radius-md)"
			role="group"
			aria-labelledby="ov-doc-vis-label"
		>
			{#each VIS_OPTIONS as option (option.value)}
				<button
					aria-pressed={docVisibility === option.value}
					style="border-radius:var(--radius-sm)"
					onclick={() => (docVisibility = option.value)}
				>
					{option.label}
				</button>
			{/each}
		</div>
		<span class="hint">
			Private is just you and assignees. You can share it by link or make it public later.
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newDocOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={!docTitle.trim() || busy}
			onclick={createDoc}
		>
			Create document
		</button>
	{/snippet}
</Dialog>

{#if placeCardId}
	<PlaceCardDialog cardId={placeCardId} boards={data.rail?.boards ?? []} bind:open={placeOpen} />
{/if}

<Dialog bind:open={newCardOpen} title="New card" onsubmit={createCard}>
	<div class="field">
		<label for="card-title">Title</label>
		<input
			class="input"
			id="card-title"
			bind:value={cardTitle}
			data-autofocus
			placeholder="Something to do"
		/>
		<span class="hint">
			Created without a board, so it lands in your inbox. You can place it on one later.
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (newCardOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={!cardTitle.trim() || busy}
			onclick={createCard}
		>
			Create card
		</button>
	{/snippet}
</Dialog>

<style>
	.welcome {
		margin-bottom: var(--space-6);
	}
	/* One box, four figures, hairline dividers between them. */
	.summary {
		display: grid;
		grid-template-columns: repeat(4, minmax(0, 1fr));
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface);
	}
	.summary > div {
		display: flex;
		flex-direction: column;
		gap: 6px;
		padding: var(--space-4) var(--space-5);
	}
	.summary > div + div {
		border-left: 1px solid var(--line);
	}
	.summary .k {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.summary .n {
		font: 600 var(--text-2xl) / 1 var(--font-ui);
		letter-spacing: -0.02em;
		color: var(--ink);
	}

	.split {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 380px;
		gap: var(--space-5);
		align-items: start;
		margin-top: var(--space-5);
	}
	.stack {
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
		min-width: 0;
	}
	.panel-hd .count {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.panel-hd .link {
		font-size: var(--text-sm);
	}
	.row .nm {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.where {
		font-size: var(--text-sm);
		color: var(--ink-3);
		white-space: nowrap;
	}
	.when {
		min-width: 4.5em;
		text-align: right;
		font-size: var(--text-sm);
		color: var(--ink-3);
		white-space: nowrap;
	}
	.row :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.place {
		position: relative;
		z-index: 1;
	}
	/* Stretched link: covers the whole row so it stays one click target, while
	   the place button sits above it on its own z-index. */
	.rowlink {
		display: flex;
		align-items: center;
		flex: 1;
		min-width: 0;
		color: inherit;
		text-decoration: none;
	}
	.rowlink::after {
		content: '';
		position: absolute;
		inset: 0;
	}
	.quiet {
		padding: var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
		text-wrap: pretty;
	}
	.activity-body {
		padding: 0 var(--space-4) var(--space-2);
	}
	.activity-ft {
		padding: var(--space-2) var(--space-4);
		border-top: 1px solid var(--line);
	}
	.more {
		margin-left: -8px;
	}

	/* Two columns: the panel rests where it naturally sits (measured by
	   fitViewport, since the figures above it re-wrap with the width), stays
	   there while the left column scrolls, and never runs past the window.
	   The list scrolls inside it and "Load more" stays in view beneath. */
	@media (min-width: 1101px) {
		.activity {
			position: sticky;
			top: var(--fit-top, 0px);
			/* Floor for very short windows: a list squeezed to a sliver is worse
			   than a panel that runs a little past the fold. */
			max-height: max(280px, calc(100vh - var(--fit-top, 0px) - var(--space-6)));
			display: flex;
			flex-direction: column;
		}
		.activity-body {
			flex: 1 1 auto;
			min-height: 0;
			overflow-y: auto;
		}
	}

	@media (max-width: 1100px) {
		.split {
			grid-template-columns: minmax(0, 1fr);
		}
	}
	@media (max-width: 720px) {
		.summary {
			grid-template-columns: repeat(2, minmax(0, 1fr));
		}
		.summary > div:nth-child(3) {
			border-left: none;
		}
		.summary > div:nth-child(n + 3) {
			border-top: 1px solid var(--line);
		}
		.where {
			display: none;
		}
	}
</style>
