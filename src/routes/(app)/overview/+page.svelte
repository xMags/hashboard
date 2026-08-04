<script lang="ts">
	import { goto, invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Feed from '$lib/components/Feed.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import PlaceCardDialog from '$lib/components/PlaceCardDialog.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import PrincipalSet from '$lib/components/PrincipalSet.svelte';
	import { compactAge, dueState, eventTime, isoInstant, type DueState } from '$lib/format';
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
		{ value: 'link-read', label: 'Link — view' },
		{ value: 'link-write', label: 'Link — edit' },
		{ value: 'public', label: 'Public' }
	];
	let cardTitle = $state('');
	let busy = $state(false);
	let placeOpen = $state(false);
	let placeCardId = $state<string | null>(null);

	const boardMembers = (ids: string[]) =>
		ids.flatMap((id) => (data.principals[id] ? [data.principals[id]] : []));

	// Most-urgent first: overdue, due soon, then the rest by due date.
	const DUE_ORDER: Record<DueState, number> = { overdue: 0, soon: 1, later: 2, none: 3 };
	const myWork = $derived(
		[...data.myWork].sort((a, b) => {
			const byUrgency = DUE_ORDER[dueState(a.dueAt)] - DUE_ORDER[dueState(b.dueAt)];
			if (byUrgency !== 0) return byUrgency;
			return (a.dueAt ?? '~').localeCompare(b.dueAt ?? '~');
		})
	);

	let showArchived = $state(false);

	async function restore(kind: 'boards' | 'cards', id: string) {
		const ok = await attempt(() => api.post(`/${kind}/${id}/unarchive`), 'Could not restore it');
		if (ok) await invalidateAll();
	}

	/** Bar heights for the four-column board preview, normalised to the tallest. */
	function barHeights(counts: number[]): number[] {
		const max = Math.max(1, ...counts);
		return counts.map((n) => Math.max(3, Math.round((n / max) * 16)));
	}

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
		// the LAYOUT's — and the rail is layout data. Without it you land on the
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

<svelte:head><title>Overview — hashboard</title></svelte:head>

<div class="page page--wide">
	<div class="page-hd">
		<div>
			<h1>Overview</h1>
			<p>
				{data.boards.length}
				{data.boards.length === 1 ? 'board' : 'boards'}, {data.docTotal}
				{data.docTotal === 1 ? 'document' : 'documents'}, {data.inbox.length}
				{data.inbox.length === 1 ? 'card that has' : 'cards that have'} not been filed yet.
			</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm" onclick={() => (newDocOpen = true)}>
			<Icon name="doc" /> New document
		</button>
		<button class="btn btn--sm btn--primary" onclick={() => (newBoardOpen = true)}>
			<Icon name="plus" /> New board
		</button>
	</div>

	<!-- boards ----------------------------------------------------------- -->
	<section class="sect">
		<div class="secthd">
			<h2>Boards</h2>
			<span class="n">{data.boards.length}</span>
		</div>

		{#if data.boards.length}
			<div class="grid grid--boards">
				{#each data.boards as board (board.id)}
					<a class="boardcard" href={routes.board(board.id)}>
						<h3>
							{board.name}
							{#if board.visibility === 'public'}
								<span class="badge" style="vertical-align:2px;margin-left:4px">
									<Icon name="globe" /> public
								</span>
							{:else if board.visibility === 'link-read' || board.visibility === 'link-write'}
								<span class="badge" style="vertical-align:2px;margin-left:4px">
									<Icon name="link" /> link
								</span>
							{/if}
						</h3>
						{#if board.description}<p>{board.description}</p>{/if}
						<div class="ft">
							{#if board.columnCounts.length}
								<span class="minicols">
									{#each barHeights(board.columnCounts) as height, i (i)}
										<i style="height:{height}px"></i>
									{/each}
								</span>
							{/if}
							<span class="g">{board.cardCount} {board.cardCount === 1 ? 'card' : 'cards'}</span>
							<PrincipalSet principals={boardMembers(board.memberIds)} meId={data.me?.id ?? null} />
						</div>
					</a>
				{/each}
			</div>
		{:else}
			<div class="panel">
				<Empty heading="No boards yet">
					A board is a real container, not a saved search. Make one for a project and put cards on
					it.
					{#snippet action()}
						<button class="btn btn--sm btn--primary" onclick={() => (newBoardOpen = true)}>
							<Icon name="plus" /> New board
						</button>
					{/snippet}
				</Empty>
			</div>
		{/if}
	</section>

	<div class="split">
		<div class="stack">
			<!-- my work ---------------------------------------------------- -->
			{#if myWork.length}
				<section class="sect" style="margin-top:0">
					<div class="secthd">
						<h2>My work</h2>
						<span class="n">{myWork.length}</span>
					</div>
					<div class="panel">
						<div class="rows">
							{#each myWork as card (card.id)}
								{@const due = dueState(card.dueAt)}
								<a class="row" href={routes.card(card.id)}>
									{#if card.labelIds.length && data.labels[card.labelIds[0]]}
										<LabelChip label={data.labels[card.labelIds[0]]} dotOnly />
									{/if}
									<span class="nm">{card.title}</span>
									{#if card.dueAt}
										<span
											class="g"
											class:due--soon={due === 'soon'}
											class:due--over={due === 'overdue'}
											style="display:flex;align-items:center;gap:4px;font-size:var(--text-xs)"
										>
											<Icon name="clock" />
											{eventTime(card.dueAt)}
										</span>
									{/if}
									{#if card.visibility === 'public'}
										<span class="badge"><Icon name="globe" /> public</span>
									{:else if card.visibility === 'link-read' || card.visibility === 'link-write'}
										<span class="badge"><Icon name="link" /> link</span>
									{/if}
									<time class="data" datetime={isoInstant(card.updatedAt)}>
										{compactAge(card.updatedAt)}
									</time>
								</a>
							{/each}
						</div>
					</div>
				</section>
			{/if}

			<!-- inbox ------------------------------------------------------ -->
			<section class="sect" class:mt0={!myWork.length}>
				<div class="secthd">
					<h2>Inbox</h2>
					<span class="n">{data.inbox.length}</span>
					<span class="sp"></span>
					<button class="btn btn--sm btn--ghost" onclick={() => (newCardOpen = true)}>
						<Icon name="plus" /> New card
					</button>
				</div>

				<div class="panel">
					{#if data.inbox.length}
						<div class="rows">
							{#each data.inbox as card (card.id)}
								<!-- A button cannot nest inside an anchor, so the row is a div
								     whose link stretches over it; the action sits above. -->
								<div class="row" style="position:relative">
									{#if card.labelIds.length && data.labels[card.labelIds[0]]}
										<LabelChip label={data.labels[card.labelIds[0]]} dotOnly />
									{/if}
									<a class="rowlink" href={routes.card(card.id)}>
										<span class="nm">{card.title}</span>
									</a>
									{#if card.visibility === 'public'}
										<span class="badge"><Icon name="globe" /> public</span>
									{:else if card.visibility === 'link-read' || card.visibility === 'link-write'}
										<span class="badge"><Icon name="link" /> link</span>
									{/if}
									<PrincipalSet
										principals={card.assigneeIds.flatMap((id) =>
											data.principals[id] ? [data.principals[id]] : []
										)}
										meId={data.me?.id ?? null}
									/>
									<time class="data" datetime={isoInstant(card.createdAt)}>
										{compactAge(card.createdAt)}
									</time>
									<button
										class="btn btn--sm btn--ghost"
										style="position:relative;z-index:1"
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
						<!-- Whole-panel emptiness is where the display blob belongs. -->
						<Empty heading="Inbox is clear">
							Cards without a board land here — from the web, from
							<code class="tag-mono">POST /api/v1/cards</code>, or from an agent over MCP.
							{#snippet action()}
								<button class="btn btn--sm" onclick={() => (newCardOpen = true)}>
									<Icon name="plus" /> New card
								</button>
							{/snippet}
						</Empty>
					{/if}
				</div>
			</section>

			<!-- documents -------------------------------------------------- -->
			<section class="sect">
				<div class="secthd">
					<h2>Documents</h2>
					<span class="n">{data.docTotal}</span>
					<span class="sp"></span>
					<a class="link" href={routes.docs()} style="font-size:var(--text-sm)">All documents</a>
				</div>
				<div class="panel">
					{#if data.docs.length}
						<div class="rows">
							{#each data.docs as doc (doc.id)}
								<a class="row" href={routes.doc(doc.id)}>
									<svg class="ico"><use href="#i-doc" /></svg>
									<span class="nm">{doc.title ?? 'Untitled'}</span>
									{#if doc.visibility === 'public'}
										<span class="badge" style="margin-left:auto">
											<Icon name="globe" /> public
										</span>
									{:else if doc.visibility === 'link-read' || doc.visibility === 'link-write'}
										<span class="badge" style="margin-left:auto">
											<Icon name="link" /> link
										</span>
									{/if}
									<time class="data" datetime={isoInstant(doc.updatedAt)}>
										v{doc.version} · {compactAge(doc.updatedAt)}
									</time>
								</a>
							{/each}
						</div>
					{:else}
						<Empty heading="No documents yet">
							Documents are for the things that are not tasks — specs, notes, runbooks.
							{#snippet action()}
								<button class="btn btn--sm" onclick={() => (newDocOpen = true)}>
									<Icon name="doc" /> New document
								</button>
							{/snippet}
						</Empty>
					{/if}
				</div>
			</section>

			<!-- archive ---------------------------------------------------- -->
			{#if data.archivedBoards.length || data.archivedLoose.length}
				<section class="sect">
					<div class="secthd">
						<h2>Archived</h2>
						<span class="n">{data.archivedBoards.length + data.archivedLoose.length}</span>
						<span class="sp" style="flex:1"></span>
						<button class="btn btn--sm btn--ghost" onclick={() => (showArchived = !showArchived)}>
							<Icon name="archive" />
							{showArchived ? 'Hide' : 'Show'}
						</button>
					</div>
					{#if showArchived}
						<div class="panel">
							<div class="rows">
								{#each data.archivedBoards as board (board.id)}
									<div class="row" style="cursor:default">
										<Icon name="board" />
										<span class="nm" style="flex:1">{board.name}</span>
										<span class="sub">board</span>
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
										<span class="nm" style="flex:1">{card.title}</span>
										<span class="sub">card</span>
										<button
											class="btn btn--sm btn--ghost"
											onclick={() => restore('cards', card.id)}
										>
											Restore
										</button>
									</div>
								{/each}
							</div>
						</div>
					{/if}
				</section>
			{/if}
		</div>

		<!-- activity + agents --------------------------------------------- -->
		<aside>
			<div class="panel">
				<div class="panel-hd">
					<h2>Activity</h2>
					<span class="sp"></span>
					<span class="tag-mono">?limit={data.feedLimit}</span>
				</div>
				<div style="padding: 0 var(--space-4) var(--space-2)">
					{#if data.feed.length}
						<Feed items={data.feed} principals={data.principals} meId={data.me?.id ?? null} />
						{#if data.feedHasMore}
							<a
								class="btn btn--sm btn--ghost"
								style="margin:var(--space-2) 0 var(--space-2) -8px"
								href="{routes.overview()}?activity={data.feedLimit + 20}"
								data-sveltekit-noscroll
							>
								Show more
							</a>
						{/if}
					{:else}
						<p style="padding:var(--space-4) 0;color:var(--ink-3);font-size:var(--text-sm)">
							Nothing has happened yet.
						</p>
					{/if}
				</div>
			</div>

			<!-- Agents get a panel of their own, because "first-class user" has
			     to be visible somewhere other than a schema comment. -->
			<div class="panel" style="margin-top:var(--space-5)">
				<div class="panel-hd">
					<h2>Agents</h2>
					<span class="sp"></span>
					<a class="btn btn--sm btn--ghost" href={routes.agents()}
						><Icon name="plus" label="Add an agent" /></a
					>
				</div>
				{#if data.agents.length}
					<div class="rows">
						{#each data.agents as agent (agent.id)}
							<div class="row" style="cursor:default">
								<Principal principal={{ kind: 'agent', displayName: agent.displayName }} />
								<span style="min-width:0">
									<span class="nm" style="display:block">{agent.displayName}</span>
									<span class="sub">
										acts as {agent.ownerName} · {agent.assignedCount}
										{agent.assignedCount === 1 ? 'card' : 'cards'} assigned
									</span>
								</span>
								<span class="data">
									{agent.tokenCount}
									{agent.tokenCount === 1 ? 'token' : 'tokens'}
								</span>
							</div>
						{/each}
					</div>
				{:else}
					<div style="padding:var(--space-4)">
						<p style="color:var(--ink-3);font-size:var(--text-sm);line-height:var(--leading-ui)">
							No agents yet. An agent is a principal with its own identity and its own attribution —
							not a webhook.
						</p>
						<a class="btn btn--sm" href={routes.agents()} style="margin-top:var(--space-3)">
							<Icon name="bot" /> Add an agent
						</a>
					</div>
				{/if}
			</div>
		</aside>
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
	/* Page-level layout, lifted from the overview mockup's own <style> block.
	   Scoped here rather than added to app.css: these describe this page's
	   composition, not a component anyone else reuses. */

	/* Stretched link: covers the whole row so it stays one click target, while
	   the place button sits above it on its own z-index. */
	.rowlink {
		display: flex;
		align-items: center;
		gap: var(--space-3);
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

	.split {
		display: grid;
		grid-template-columns: 1fr 340px;
		gap: var(--space-5);
		align-items: start;
		margin-top: var(--space-8);
	}
	/* Grid items are `min-width: auto`, so a track refuses to go below its
	   content's min-content width — which on a phone meant the activity rail
	   held the page a few pixels wider than the screen. */
	.split > * {
		min-width: 0;
	}
	.sect + .sect {
		margin-top: var(--space-8);
	}
	.secthd {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.secthd h2 {
		font: 600 var(--text-lg) / 1 var(--font-display);
		letter-spacing: var(--tracking-display);
	}
	.secthd .n {
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}
	.mt0 {
		margin-top: 0;
	}

	@media (max-width: 1100px) {
		.split {
			grid-template-columns: 1fr;
		}
	}

	/* Above this the left column has more width than its rows can spend, and
	   stretching a card title to 1200px only moves the emptiness inside the
	   row. So the sections go two-up instead: the width buys more of the page
	   visible at once rather than longer lines. `.sect + .sect` margins are
	   dropped here because the grid gap does that job — keeping both would
	   double the space between stacked pairs. */
	@media (min-width: 1500px) {
		.stack {
			display: grid;
			grid-template-columns: 1fr 1fr;
			gap: var(--space-5);
			/* No `align-items: start`: a subgrid item must stretch across the
			   rows it spans to inherit them, and starting it collapses the
			   subgrid back to its own content. */
		}
		/* Each section hands its header and its body to the SAME two rows of the
		   parent grid, so a header carrying a button cannot push its panel out
		   of line with the panel beside it. Side by side that disagreement is
		   the 8px between a `btn--sm` and a plain link, and it reads as sloppy
		   in a way it never did when the sections were stacked. */
		.stack > .sect {
			margin-top: 0;
			display: grid;
			grid-template-rows: subgrid;
			grid-row: span 2;
		}
		/* A button is a box, not text. Letting it into the header's baseline
		   group drags the heading down by its padding — invisible while the
		   sections are stacked, a 6px stagger the moment two headings sit side
		   by side. Centring it leaves the h2/count baseline pair untouched. */
		.stack .secthd .btn {
			align-self: center;
		}
	}
</style>
