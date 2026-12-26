<script lang="ts">
	import { goto, invalidateAll, preloadData, pushState, replaceState } from '$app/navigation';
	import { tick, untrack } from 'svelte';
	import { routes } from '$lib/routes';
	import { page } from '$app/state';
	import { api, attempt } from '$lib/api';
	import { cardDrag, type CardDrop } from '$lib/actions/card-drag';
	import {
		insertionIndex,
		isDoneColumn,
		LATEST_COUNT,
		latestFirst,
		storedNeighbours
	} from '$lib/board-columns';
	import BoardIconDialog from '$lib/components/BoardIconDialog.svelte';
	import BoardMark from '$lib/components/BoardMark.svelte';
	import CardBody from '$lib/components/CardBody.svelte';
	import CardComposer from '$lib/components/CardComposer.svelte';
	import CardMeta from '$lib/components/CardMeta.svelte';
	import CardTile from '$lib/components/CardTile.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelFilter from '$lib/components/LabelFilter.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import PrincipalSet from '$lib/components/PrincipalSet.svelte';
	import Skeleton from '$lib/components/Skeleton.svelte';
	import { dismissable } from '$lib/actions/dismiss';
	import { morph } from '$lib/motion';
	import ShareMenu from '$lib/components/ShareMenu.svelte';
	import ShareOptions from '$lib/components/ShareOptions.svelte';
	import { VISIBILITY_ICON, VISIBILITY_SHORT } from '$lib/visibility';
	import type { CardView, ColumnView, Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	type Group = { column: ColumnView; cards: CardView[] };

	function build(columns: ColumnView[], cards: CardView[]): Group[] {
		return columns.map((column) => ({
			column,
			cards: cards
				.filter((card) => card.columnId === column.id)
				// Plain code-unit order, the order SQLite and `posBetween` use.
				// `localeCompare` folds case, so it put mixed-case keys in a
				// different order from the server, and a drop between two such
				// cards sent neighbours the server then rejected.
				.sort((a, b) => {
					const x = a.pos ?? '';
					const y = b.pos ?? '';
					return x < y ? -1 : x > y ? 1 : 0;
				})
		}));
	}

	// Writable derived: a drop reorders it optimistically, and it re-seeds from
	// the server whenever new data arrives. That is what makes the server the
	// tiebreaker: an optimistic move the API rejects is corrected on the next
	// load, without a separate effect to keep the two in step.
	let groups = $derived(build(data.columns, data.cards));

	let addingTo = $state<string | null>(null);
	let addingColumn = $state(false);
	let newColumnName = $state('');
	// Seeded from ?labels= so a filtered board survives reload and can be
	// shared; toggles update the URL shallowly (no load rerun for a filter).
	let labelFilter = $state<string[]>(
		untrack(() => page.url.searchParams.get('labels')?.split(',').filter(Boolean) ?? [])
	);

	function setFilter(next: string[]) {
		labelFilter = next;
		const url = new URL(page.url);
		if (next.length) url.searchParams.set('labels', next.join(','));
		else url.searchParams.delete('labels');
		// A query-param-only update of the CURRENT url; no route to resolve.
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		replaceState(url, page.state);
	}
	let boardMenuOpen = $state(false);
	// Phones have no share button: its options open inside the board's menu.
	let boardMenuPanel = $state<'actions' | 'share'>('actions');
	let iconDialogOpen = $state(false);
	// Phones show one column at a time, picked from a row of tabs. Falls back
	// to the first column when the chosen one is gone (archived, filtered out
	// by a reload), so a tab is always selected. "New card" adds to this column
	// too: on a phone the one on screen, elsewhere the first.
	let phoneColumn = $state<string | null>(null);
	const phoneColumnId = $derived(
		groups.find((g) => g.column.id === phoneColumn)?.column.id ?? groups[0]?.column.id ?? null
	);
	// Writable deriveds: the inputs own them while typing, re-seeded on load.
	let boardName = $derived(data.board.name);
	let boardDescription = $derived(data.board.description ?? '');

	/** The board's archive, fetched on demand, not part of the main payload. */
	type ArchivedPayload = {
		columns: Array<{ id: string; name: string }>;
		cards: Array<{ id: string; title: string }>;
	};
	let archived = $state<ArchivedPayload | null>(null);

	const members = $derived(
		data.memberIds.flatMap((id) => (data.principals[id] ? [data.principals[id]] : []))
	);
	const openCard = $derived(page.state.card ?? null);
	const allLabels = $derived(Object.values(data.labels));

	const boardPath = $derived(`/boards/${data.board.id}`);
	const SHARE_NOTE = 'Everyone who can see this board can see the cards on it.';

	/** A card passes the filter if it carries EVERY selected label. */
	function visible(cards: CardView[]): CardView[] {
		if (labelFilter.length === 0) return cards;
		return cards.filter((card) => labelFilter.every((id) => card.labelIds.includes(id)));
	}

	/** How many finished cards each "Done" column shows, once it is not the default. */
	let doneLimits = $state<Record<string, number>>({});
	const doneLimit = (columnId: string) => doneLimits[columnId] ?? LATEST_COUNT;

	/** The cards a column draws, in the order it draws them. */
	function displayed({ column, cards }: Group): CardView[] {
		const matching = visible(cards);
		return isDoneColumn(column.name) ? latestFirst(matching, doneLimit(column.id)) : matching;
	}

	// --- opening a card ---------------------------------------------------
	/**
	 * Open a card as an overlay, with the URL becoming /cards/:id.
	 *
	 * `preloadData` runs the card page's own load, so the overlay is populated
	 * by exactly the same server code that renders the standalone page; there
	 * is no second, overlay-shaped query to keep in step. If the load fails or
	 * this is not a client-side navigation, fall through to a real navigation
	 * so the card still opens.
	 */
	/** How long a card may take to load before the overlay opens empty. */
	const PENDING_DELAY_MS = 120;
	/**
	 * The card whose overlay is open but still loading, drawn as a skeleton.
	 * Cleared when its data arrives, or when it is closed first.
	 */
	let pendingCard = $state<string | null>(null);
	/** Bumped per open, so a slow load that was overtaken lands nowhere. */
	let opening = 0;

	async function open(id: string) {
		const href = routes.card(id);
		const ticket = ++opening;
		const load = preloadData(href);

		// Fast loads (most of them) open straight into the finished card. A
		// slow one opens the overlay at once, empty, so the click is answered
		// before the data is.
		const slow = await Promise.race([
			load.then(() => false),
			new Promise<boolean>((resolve) => setTimeout(() => resolve(true), PENDING_DELAY_MS))
		]);
		if (ticket !== opening) return;
		if (slow) {
			await morph(
				tileFor(id),
				async () => {
					pendingCard = id;
					await tick();
				},
				cardSheet
			);
		}

		const result = await load;
		// Overtaken by another open, or closed while it was still loading.
		if (ticket !== opening || (slow && pendingCard !== id)) return;
		if (result.type === 'loaded' && result.status === 200) {
			const show = async () => {
				pendingCard = null;
				pushState(href, { card: result.data as App.PageState['card'] });
				await tick();
			};
			// The tile grows into the overlay. The board stays mounted, so the
			// same tile is what the overlay shrinks back into on close. Already
			// open as a skeleton, the content simply fills it in.
			if (slow) await show();
			else await morph(tileFor(id), show, cardSheet);
		} else {
			pendingCard = null;
			await goto(href);
		}
	}

	let boardEl = $state<HTMLElement | null>(null);
	const tileFor = (id: string) =>
		boardEl?.querySelector<HTMLElement>(`.card[data-card-id="${CSS.escape(id)}"]`) ?? null;
	const cardSheet = () => document.querySelector<HTMLElement>('.sheet--card');

	/**
	 * Re-read the open card WITHOUT navigating.
	 *
	 * The overlay renders from `page.state`, and SvelteKit resets that state on
	 * every navigation, including the one `invalidateAll()` performs. Calling
	 * it from inside the overlay therefore unmounted the overlay mid-edit and
	 * left the URL pointing at a card that was no longer on screen. So the
	 * refresh re-runs the card's own load through `preloadData` and swaps the
	 * result straight back into history state.
	 *
	 * `replaceState`, not `pushState`: refreshing a card you are already looking
	 * at is not a new history entry, and Back must still return to the board.
	 */
	let refreshCount = 0;

	async function refreshOpenCard() {
		const current = page.state.card;
		if (!current) return;
		const href = routes.card(current.card.id);
		// `preloadData` memoises by href, so asking a second time hands back the
		// FIRST answer, which, after a mutation, is exactly the stale one. The
		// card's load reads only `?feed=` and ignores every other parameter, so
		// varying one is enough to make it run again. It never reaches the
		// address bar: the fresh data is stored under the clean href below.
		const result = await preloadData(`${href}?refresh=${++refreshCount}`);
		if (result.type === 'loaded' && result.status === 200) {
			replaceState(href, { card: result.data as App.PageState['card'] });
		}
		// The tiles behind the scrim now disagree with the card (comment counts,
		// labels, assignees). Refreshing them here would reset `page.state` and
		// close the overlay, so it is deferred until the overlay is gone.
		boardStale = true;
	}

	/**
	 * The board's own data is refreshed once the overlay closes, by whichever
	 * route closed it: the close button, Escape, or the browser's Back. Doing
	 * it on close rather than on mutation is what keeps the overlay alive.
	 */
	let boardStale = false;
	$effect(() => {
		if (openCard || !boardStale) return;
		boardStale = false;
		invalidateAll();
	});

	/**
	 * Close by going Back (the overlay lives in history state), shrinking the
	 * overlay into its tile. The browser's own Back button skips the
	 * animation: by the time `popstate` arrives the overlay is already gone,
	 * and a view transition can only start from what is still on screen.
	 */
	function close() {
		// Still loading: nothing was pushed to history, so there is nothing
		// to go Back from. Dropping the pending card cancels the open.
		if (pendingCard && !openCard) {
			const id = pendingCard;
			opening++;
			morph(
				cardSheet(),
				async () => {
					pendingCard = null;
					await tick();
				},
				() => tileFor(id)
			);
			return;
		}
		const id = openCard?.card.id;
		morph(
			cardSheet(),
			() =>
				new Promise<void>((resolve) => {
					// SvelteKit applies the history state in its own popstate
					// listener, registered before this one; the render follows
					// on the next tick. The timeout keeps a missed event from
					// holding the page frozen inside the transition.
					const done = () => {
						removeEventListener('popstate', done);
						clearTimeout(timer);
						tick().then(resolve);
					};
					const timer = setTimeout(done, 400);
					addEventListener('popstate', done);
					history.back();
				}),
			() => (id ? tileFor(id) : null)
		);
	}

	// --- mutations --------------------------------------------------------
	async function moveCard(drop: CardDrop) {
		// Optimistic: reorder locally first so the card stays where it was
		// dropped instead of snapping back while the request is in flight.
		const from = groups.find((g) => g.column.id === drop.fromColumnId);
		const to = groups.find((g) => g.column.id === drop.toColumnId);
		if (!from || !to) return;
		const index = from.cards.findIndex((c) => c.id === drop.cardId);
		if (index === -1) return;
		const card = from.cards[index];
		const moved = { ...card, columnId: to.column.id, boardId: to.column.boardId };

		const storedIds = to.cards.map((c) => c.id).filter((id) => id !== drop.cardId);
		const isLatestFirst = isDoneColumn(to.column.name);
		const neighbours = isLatestFirst ? storedNeighbours(drop, storedIds) : drop;
		const at = insertionIndex(neighbours, storedIds);
		// One more card fits in, so neither this one nor the last drops out of sight.
		if (isLatestFirst && from !== to) doneLimits[to.column.id] = doneLimit(to.column.id) + 1;

		// Reassigned, not spliced in place: a derived value is not deeply
		// reactive, so mutating its arrays changed nothing on screen and the
		// card sat in its old place until the server answered.
		groups = groups.map((g) => {
			let cards = g.cards;
			if (g === from) cards = cards.filter((c) => c.id !== drop.cardId);
			if (g === to) cards = [...cards.slice(0, at), moved, ...cards.slice(at)];
			return cards === g.cards ? g : { ...g, cards };
		});

		const ok = await attempt(
			() =>
				api.post(`/cards/${drop.cardId}/move`, {
					columnId: drop.toColumnId,
					prevId: neighbours.prevId,
					nextId: neighbours.nextId
				}),
			'Could not move the card'
		);
		// Reload either way: on success to pick up the server's real `pos`, on
		// failure to undo the optimistic move.
		await invalidateAll();
		if (!ok) return;
	}

	async function addCard(columnId: string, title: string) {
		const ok = await attempt(
			() => api.post('/cards', { title, columnId }),
			'Could not add the card'
		);
		addingTo = null;
		if (ok) await invalidateAll();
	}

	/** The composer's input, so it can be handed focus for the next column. */
	let columnInput = $state<HTMLInputElement | null>(null);

	async function addColumn() {
		const name = newColumnName.trim();
		if (!name) return;
		const ok = await attempt(
			() => api.post(`/boards/${data.board.id}/columns`, { name }),
			'Could not add the column'
		);
		newColumnName = '';
		if (!ok) {
			addingColumn = false;
			return;
		}
		await invalidateAll();
		// Boards are set up a few columns at a time (todo, doing, done), so the
		// composer stays open and focused for the next one instead of making you
		// find "+ Add column" again between each. Escape or Cancel closes it.
		columnInput?.focus();
	}

	async function renameColumn(column: ColumnView, name: string) {
		if (!name.trim() || name === column.name) return;
		const ok = await attempt(
			() => api.patch(`/columns/${column.id}`, { name: name.trim() }),
			'Could not rename the column'
		);
		if (ok) await invalidateAll();
	}

	let confirmingArchiveColumn = $state(false);
	let archivingColumn = $state<ColumnView | null>(null);

	async function archiveColumn() {
		const column = archivingColumn;
		if (!column) return;
		const ok = await attempt(
			() => api.post(`/columns/${column.id}/archive`),
			'Could not archive the column'
		);
		if (ok) {
			if (archived) await loadArchived();
			await invalidateAll();
		}
	}

	/** Menu-based reorder: swap with the neighbor on that side. */
	async function nudgeColumn(column: ColumnView, dir: -1 | 1) {
		const order = groups.map((g) => g.column);
		const at = order.findIndex((c) => c.id === column.id);
		const to = at + dir;
		if (to < 0 || to >= order.length) return;
		const body =
			dir === -1
				? { prevId: order[to - 1]?.id ?? null, nextId: order[to].id }
				: { prevId: order[to].id, nextId: order[to + 1]?.id ?? null };
		const ok = await attempt(
			() => api.post(`/columns/${column.id}/move`, body),
			'Could not move the column'
		);
		if (ok) await invalidateAll();
	}

	// --- board management -------------------------------------------------
	async function renameBoard() {
		if (!data.canWrite) return;
		const next = boardName.trim();
		if (!next || next === data.board.name) {
			boardName = data.board.name;
			return;
		}
		const ok = await attempt(
			() => api.patch(`/boards/${data.board.id}`, { name: next }),
			'Could not rename the board'
		);
		if (ok) await invalidateAll();
		else boardName = data.board.name;
	}

	async function saveDescription() {
		if (!data.canWrite) return;
		const next = boardDescription.trim();
		if (next === (data.board.description ?? '')) return;
		const ok = await attempt(
			() => api.patch(`/boards/${data.board.id}`, { description: next || null }),
			'Could not change the description'
		);
		if (ok) await invalidateAll();
		else boardDescription = data.board.description ?? '';
	}

	async function setBoardVisibility(visibility: Visibility) {
		if (visibility === data.board.visibility) return;
		const ok = await attempt(
			() => api.patch(`/boards/${data.board.id}`, { visibility }),
			'Could not change the visibility'
		);
		if (ok) await invalidateAll();
	}

	let confirmingArchiveBoard = $state(false);

	async function archiveBoard() {
		const ok = await attempt(
			() => api.post(`/boards/${data.board.id}/archive`),
			'Could not archive the board'
		);
		if (ok) await goto(routes.overview());
	}

	// --- archive panel ----------------------------------------------------
	async function loadArchived() {
		await attempt(async () => {
			archived = await api.get<ArchivedPayload>(`/boards/${data.board.id}/archived`);
		}, 'Could not load the archive');
	}

	async function unarchive(kind: 'card' | 'column', id: string) {
		const ok = await attempt(
			() => api.post(`/${kind}s/${id}/unarchive`),
			`Could not restore the ${kind}`
		);
		if (!ok) return;
		await loadArchived();
		await invalidateAll();
	}
</script>

<svelte:head><title>{data.board.name} · hashboard</title></svelte:head>

{#snippet composer(columnId: string)}
	<CardComposer onadd={(title) => addCard(columnId, title)} oncancel={() => (addingTo = null)} />
{/snippet}

{#snippet boardActions(closeMenu: () => void)}
	<a href={routes.boardActivity(data.board.id)}>
		<Icon name="history" /> Board activity
	</a>
	{#if data.canWrite}
		<button
			onclick={() => {
				closeMenu();
				iconDialogOpen = true;
			}}
		>
			<Icon name="image" /> Icon and colour
		</button>
	{/if}
	<button
		onclick={() => {
			closeMenu();
			if (archived) archived = null;
			else loadArchived();
		}}
	>
		<Icon name="archive" />
		{archived ? 'Hide archived' : 'Show archived'}
	</button>
	{#if data.canAdminister}
		<hr />
		<button
			class="danger"
			onclick={() => {
				closeMenu();
				confirmingArchiveBoard = true;
			}}
		>
			<Icon name="archive" /> Archive board
		</button>
	{/if}
{/snippet}

<div class="boardbar">
	<div class="boardbar-title">
		<h1>
			<BoardMark board={data.board} />
			<span class="sr-only">{data.board.name}</span>
			<input
				class="inline-edit"
				bind:value={boardName}
				readonly={!data.canWrite}
				onblur={renameBoard}
				onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
				aria-label="Board name"
			/>
		</h1>
		{#if data.board.description || data.canWrite}
			<div class="desc wide-only">
				<input
					class="inline-edit"
					bind:value={boardDescription}
					readonly={!data.canWrite}
					onblur={saveDescription}
					onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
					aria-label="Board description"
					placeholder={data.canWrite ? 'Add a description' : ''}
				/>
			</div>
		{/if}
	</div>
	<!-- No `.sp` spacer: it is `flex: 1` and so is the title block above, so the
	     two shared the free space evenly and the name got half the room it had.
	     Short names hid it; anything longer clipped. The title block growing on
	     its own already pushes everything after it to the right. -->

	<!-- Phones get two rows instead of this bar's four: the title with "New card"
	     and the menu, then the column tabs with the filter. Sharing and the
	     description move into the menu there. -->
	<span class="wide-only">
		<PrincipalSet principals={members} meId={data.me?.id ?? null} />
		<LabelFilter labels={allLabels} selected={labelFilter} onchange={setFilter} />
		<ShareMenu
			visibility={data.board.visibility}
			canAdminister={data.canAdminister}
			onchange={setBoardVisibility}
			resourcePath={boardPath}
			note={SHARE_NOTE}
		/>
	</span>

	<!-- A visitor without an account has only sharing in here, so only on phones. -->
	<span class="boardmenu" class:phone-only={!data.me}>
		<Menu bind:open={boardMenuOpen} align="right">
			{#snippet trigger({ toggle })}
				<button
					class="btn btn--sm btn--icon"
					onclick={() => {
						boardMenuPanel = 'actions';
						toggle();
					}}
				>
					<Icon name="more" label="Board actions" />
				</button>
			{/snippet}
			{#snippet children({ close: closeMenu })}
				{#if boardMenuPanel === 'share'}
					<ShareOptions
						visibility={data.board.visibility}
						canAdminister={data.canAdminister}
						onchange={setBoardVisibility}
						resourcePath={boardPath}
						note={SHARE_NOTE}
						close={closeMenu}
					/>
				{:else}
					{#if data.board.description}
						<p class="about phone-only">{data.board.description}</p>
						<hr class="phone-only" />
					{/if}
					<button class="phone-only" onclick={() => (boardMenuPanel = 'share')}>
						<Icon name={VISIBILITY_ICON[data.board.visibility]} /> Share
						<span class="mode">{VISIBILITY_SHORT[data.board.visibility]}</span>
					</button>
					{#if data.me}
						{@render boardActions(closeMenu)}
					{/if}
				{/if}
			{/snippet}
		</Menu>
	</span>

	{#if data.canWrite}
		<button
			class="btn btn--sm btn--primary newcard"
			aria-label="New card"
			onclick={() => (addingTo = phoneColumnId)}
			disabled={groups.length === 0}
		>
			<Icon name="plus" /> <span class="wide-only">New card</span>
		</button>
	{/if}
</div>

<BoardIconDialog board={data.board} bind:open={iconDialogOpen} />

{#if archived}
	<div class="archpanel">
		<div class="archhd">
			<Icon name="archive" />
			<strong>Archived</strong>
			<span class="sp"></span>
			<button class="btn btn--sm btn--ghost" onclick={() => (archived = null)}>
				<Icon name="x" label="Hide archived" />
			</button>
		</div>
		{#if archived.columns.length === 0 && archived.cards.length === 0}
			<p class="archempty">Nothing has been archived on this board.</p>
		{:else}
			{#each archived.columns as column (column.id)}
				<div class="archrow">
					<span class="nm">{column.name}</span>
					<span class="kindtag">column</span>
					<button class="btn btn--sm btn--ghost" onclick={() => unarchive('column', column.id)}>
						Restore
					</button>
				</div>
			{/each}
			{#each archived.cards as card (card.id)}
				<div class="archrow">
					<span class="nm">{card.title}</span>
					<span class="kindtag">card</span>
					<button class="btn btn--sm btn--ghost" onclick={() => unarchive('card', card.id)}>
						Restore
					</button>
				</div>
			{/each}
		{/if}
	</div>
{/if}

<!-- The overlay suppresses dragging: a pointerdown that lands on the scrim
     should dismiss the card, not start moving one behind it. -->
{#if groups.length}
	<div class="tabrow">
		<div class="coltabs" role="tablist" aria-label="Columns">
			{#each groups as group (group.column.id)}
				<button
					role="tab"
					aria-selected={group.column.id === phoneColumnId}
					onclick={() => (phoneColumn = group.column.id)}
				>
					{group.column.name}<span class="n">{visible(group.cards).length}</span>
				</button>
			{/each}
		</div>
		<LabelFilter labels={allLabels} selected={labelFilter} onchange={setFilter} compact />
	</div>
{/if}

<div
	class="board"
	bind:this={boardEl}
	use:cardDrag={{ onDrop: moveCard, enabled: !openCard && !pendingCard && data.canWrite }}
>
	{#if groups.length === 0 && !addingColumn}
		<!-- Whole-board emptiness earns the blob: there is nothing to drag,
		     nothing to drop, and one obvious next step. -->
		<div class="boardempty">
			<Empty heading="An empty board">
				Columns give cards somewhere to be. Most boards start with a todo, doing, done.
				{#snippet action()}
					{#if data.canWrite}
						<button class="btn btn--sm btn--primary" onclick={() => (addingColumn = true)}>
							<Icon name="plus" /> Add the first column
						</button>
					{/if}
				{/snippet}
			</Empty>
		</div>
	{/if}
	{#if groups.length}<div class="lanes" style:--lane-count={groups.length}>
			{#each groups as group (group.column.id)}
				{@const total = visible(group.cards).length}
				{@const shown = displayed(group)}
				{@const isDone = isDoneColumn(group.column.name)}
				<section class="col" class:col--off={group.column.id !== phoneColumnId}>
					<div class="col-hd">
						<h3>
							<!-- The heading needs text of its own: an input alone leaves it
					     without an accessible name, so assistive tech announces an
					     unlabelled level-3 heading. -->
							<span class="sr-only">{group.column.name}</span>
							<input
								class="inline-edit"
								value={group.column.name}
								readonly={!data.canWrite}
								onblur={(e) => data.canWrite && renameColumn(group.column, e.currentTarget.value)}
								onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
								aria-label="Column name"
							/>
						</h3>
						<span class="n">{total}</span>
						{#if isDone && total > 1}<span class="n">· latest first</span>{/if}
						<span class="sp"></span>
						{#if data.canWrite}
							<button
								class="btn btn--sm btn--ghost btn--icon"
								title="Add card"
								onclick={() => (addingTo = group.column.id)}
							>
								<Icon name="plus" label="Add a card to {group.column.name}" />
							</button>
							<Menu align="right">
								{#snippet trigger({ toggle })}
									<button class="btn btn--sm btn--ghost btn--icon" onclick={toggle}>
										<Icon name="more" label="Column actions" />
									</button>
								{/snippet}
								{#snippet children({ close: closeMenu })}
									{@const at = groups.findIndex((g) => g.column.id === group.column.id)}
									<button
										disabled={at === 0}
										onclick={() => {
											closeMenu();
											nudgeColumn(group.column, -1);
										}}
									>
										← Move left
									</button>
									<button
										disabled={at === groups.length - 1}
										onclick={() => {
											closeMenu();
											nudgeColumn(group.column, 1);
										}}
									>
										→ Move right
									</button>
									{#if data.canAdminister}
										<hr />
										<button
											class="danger"
											onclick={() => {
												closeMenu();
												archivingColumn = group.column;
												confirmingArchiveColumn = true;
											}}
										>
											<Icon name="archive" /> Archive column
										</button>
									{/if}
								{/snippet}
							</Menu>
						{/if}
					</div>

					<!-- The composer opens where the new card will appear: on top of a
					     newest-first column, under the cards of any other. -->
					{#if isDone && addingTo === group.column.id}
						{@render composer(group.column.id)}
					{/if}

					<div class="col-body" data-column-body={group.column.id}>
						{#each shown as card (card.id)}
							<CardTile
								{card}
								labels={data.labels}
								principals={data.principals}
								meId={data.me?.id ?? null}
								onopen={open}
							/>
						{:else}
							<!-- An empty column is a place to drop something, not a place
					     for the mascot. The blob is for whole-page emptiness. -->
							<div class="dropzone">
								{#if labelFilter.length}Nothing matches the filter{:else}No cards yet{/if}
							</div>
						{/each}
					</div>

					{#if shown.length < total}
						<button class="col-more" onclick={() => (doneLimits[group.column.id] = Infinity)}>
							Show all {total}
						</button>
					{/if}

					{#if !isDone && addingTo === group.column.id}
						{@render composer(group.column.id)}
					{/if}
				</section>
			{/each}
		</div>{/if}

	{#if !data.canWrite}
		<!-- No structure edits for read-only viewers. -->
	{:else if addingColumn}
		<div class="addcol">
			<!-- svelte-ignore a11y_autofocus -->
			<input
				class="input"
				bind:this={columnInput}
				bind:value={newColumnName}
				autofocus
				placeholder="Column name"
				onkeydown={(e) => {
					if (e.key === 'Enter') addColumn();
					if (e.key === 'Escape') addingColumn = false;
				}}
			/>
			<div class="row-h" style="margin-top:var(--space-2)">
				<button class="btn btn--sm btn--primary" onclick={addColumn}>Add</button>
				<button class="btn btn--sm btn--ghost" onclick={() => (addingColumn = false)}>Cancel</button
				>
			</div>
		</div>
	{:else if groups.length}
		<button class="addcol" title="Add column" onclick={() => (addingColumn = true)}>
			<Icon name="plus" label="Add column" />
		</button>
	{/if}
</div>

<!-- ======================================================================
     CARD OVERLAY
     The URL is already /cards/:id; the board stays mounted behind. A deep
     link to the same URL server-renders the full card page instead.
     ==================================================================== -->
{#if openCard || pendingCard}
	<div class="scrim">
		<div
			class="sheet sheet--card"
			role="dialog"
			aria-modal="true"
			aria-label={openCard?.card.title ?? 'Loading the card'}
			use:dismissable={close}
		>
			{#if openCard}
				<div class="sheet-hd">
					<div style="min-width:0">
						<div class="crumbs" style="margin-bottom:var(--space-2)">
							{#if openCard.board}
								<a href={routes.board(openCard.board.id)}>{openCard.board.name}</a>
								{#if openCard.column}<span class="sep">/</span><span>{openCard.column.name}</span
									>{/if}
							{:else}
								<span>Inbox</span>
							{/if}
						</div>
						<h2>{openCard.card.title}</h2>
					</div>
					<span class="sp"></span>
					<a
						class="btn btn--sm btn--ghost btn--icon"
						href={routes.card(openCard.card.id)}
						title="Open as a page"
					>
						<Icon name="arrow" label="Open as a page" />
					</a>
					<button class="btn btn--sm btn--ghost btn--icon" onclick={close}>
						<Icon name="x" label="Close" />
					</button>
				</div>

				<div class="sheet-body">
					<aside class="sheet-side">
						<CardMeta
							card={openCard.card}
							labels={openCard.labels}
							principals={openCard.principals}
							me={data.me}
							canWrite={openCard.canWrite}
							canAdminister={openCard.canAdminister}
							linkedDocs={openCard.linkedDocs}
							linkableDocs={openCard.linkableDocs}
							compact
							refresh={refreshOpenCard}
							onleave={close}
						/>
					</aside>
					<div class="sheet-main">
						<CardBody
							cardId={openCard.card.id}
							doc={openCard.doc}
							attachments={openCard.attachments}
							comments={openCard.comments}
							feed={openCard.feed}
							feedHasMore={openCard.feedHasMore}
							feedLimit={openCard.feedLimit}
							principals={openCard.principals}
							me={data.me}
							editable={openCard.canWrite}
							refresh={refreshOpenCard}
						/>
					</div>
				</div>
			{:else}
				<!-- The card is still loading: the overlay is already open, so the
				     click is answered; the content fills in where this sits. -->
				<Skeleton kind="sheet" />
			{/if}
		</div>
	</div>
{/if}

<ConfirmDialog
	bind:open={confirmingArchiveColumn}
	title="Archive column"
	confirmLabel="Archive"
	onconfirm={archiveColumn}
>
	<b>{archivingColumn?.name}</b> and the cards in it are hidden from this board. You can restore it from
	the board's menu, under "Show archived".
</ConfirmDialog>

<ConfirmDialog
	bind:open={confirmingArchiveBoard}
	title="Archive board"
	confirmLabel="Archive"
	onconfirm={archiveBoard}
>
	<b>{data.board.name}</b> is hidden from Home and the sidebar. You can restore it from "Archived" on
	Home.
</ConfirmDialog>

<style>
	/* The board card's inline title editor sits inside `.col-hd h3`, which
	   already sets the type; the input only needs to stop being 100% wide so
	   the count and menu keep their place. */
	.col-hd h3 {
		min-width: 0;
	}
	/* The name's input is as wide as the name, so the count sits right after
	   it rather than at the far end of the header. */
	.col-hd h3 .inline-edit {
		field-sizing: content;
		width: auto;
		max-width: 180px;
	}

	.addcol .input {
		font-size: var(--text-base);
	}

	/* Phone-only: one column at a time, chosen here. On wider screens every
	   column shows and the tabs are not rendered visible at all. */
	.tabrow {
		display: none;
	}
	.wide-only,
	.boardmenu {
		display: contents;
	}
	.about {
		padding: var(--space-2);
		font-size: var(--text-sm);
		line-height: 1.45;
		color: var(--ink-2);
	}
	.mode {
		margin-left: auto;
		color: var(--ink-3);
	}
	@media (min-width: 721px) {
		.phone-only {
			display: none;
		}
	}
	@media (max-width: 720px) {
		.wide-only {
			display: none;
		}
		.boardbar h1 .inline-edit {
			text-overflow: ellipsis;
		}
		.newcard,
		.boardmenu :global(.anchor > .btn),
		.tabrow :global(.anchor > .btn) {
			position: relative;
			width: 36px;
			height: 36px;
			padding: 0;
		}
		/* A finger needs 44px; the buttons keep looking like 36. */
		.newcard::after,
		.boardmenu :global(.anchor > .btn::after),
		.tabrow :global(.anchor > .btn::after) {
			content: '';
			position: absolute;
			inset: -4px;
		}
		.boardmenu :global(.anchor > .btn) {
			border-color: transparent;
			background: transparent;
			color: var(--ink-2);
		}
		.newcard :global(svg),
		.boardmenu :global(.anchor > .btn svg),
		.tabrow :global(.anchor > .btn svg) {
			width: 20px;
			height: 20px;
		}
		/* The menu ends the row, but reads after the button people use most. */
		.boardmenu {
			display: block;
			order: 1;
		}
		.boardmenu :global(.menu),
		.tabrow :global(.menu) {
			width: 280px;
			/* What is left between the menu's top and the tab bar. */
			max-height: calc(100dvh - 180px - var(--tabbar-h));
		}
		.boardmenu :global(.menu button),
		.boardmenu :global(.menu a),
		.tabrow :global(.menu button),
		.tabrow :global(.menu a) {
			min-height: 44px;
		}
		.tabrow {
			display: flex;
			align-items: center;
			gap: var(--space-2);
			padding: 0 10px var(--space-3) var(--space-4);
		}
		.coltabs {
			flex: 1;
			min-width: 0;
			display: flex;
			gap: var(--space-1);
			overflow-x: auto;
			scrollbar-width: none;
		}
		.coltabs button {
			flex: 0 0 auto;
			display: inline-flex;
			align-items: center;
			gap: 6px;
			height: 36px;
			padding: 0 var(--space-3);
			border: none;
			border-radius: var(--radius-sm);
			background: transparent;
			color: var(--ink-2);
			font: 500 14px / 1 var(--font-ui);
			cursor: pointer;
		}
		.coltabs button[aria-selected='true'] {
			background: var(--accent-wash);
			color: var(--ink);
		}
		.coltabs .n {
			font-size: var(--text-sm);
			color: var(--ink-3);
		}
		.lanes {
			flex: 1;
			min-width: 0;
			max-width: none;
		}
		/* The tab already names the column and counts its cards; renaming,
		   reordering and adding columns is board structure, done on a wider
		   screen. */
		.lanes :global(.col-hd),
		.board :global(.addcol) {
			display: none;
		}
		.lanes :global(.col) {
			padding-top: 6px;
		}
		.lanes :global(.col.col--off) {
			display: none;
		}
		.lanes :global(.col) {
			width: auto;
			flex: 1 1 auto;
			max-width: none;
			max-height: none;
		}
	}

	.boardempty {
		flex: 1;
		display: flex;
		align-items: center;
		justify-content: center;
	}

	.boardbar h1 {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	.boardbar h1 :global(.boardmark) {
		width: 26px;
		height: 26px;
		border-radius: 7px;
		font-size: 14px;
	}
	.boardbar h1 :global(.boardmark svg) {
		width: 16px;
		height: 16px;
	}

	/* The board bar's inline editors reuse .inline-edit; the h1/desc supply
	   the type, the inputs only need to fill the line. */
	.boardbar h1 .inline-edit,
	.boardbar .desc .inline-edit {
		width: 100%;
	}

	/* Archive panel: a flat strip under the board bar, not a board column;
	   restoring is administration, not board work. */
	.archpanel {
		margin: 0 var(--space-6);
		border: 1px solid var(--line);
		border-radius: var(--radius-md);
		background: var(--surface);
		padding: var(--space-2) var(--space-4);
	}
	.archhd {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) 0;
		font-size: var(--text-sm);
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.archhd > :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.archhd .sp {
		flex: 1;
	}
	.archrow {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		padding: var(--space-2) 0;
		border-top: 1px solid var(--line-soft);
		font-size: var(--text-sm);
	}
	.archrow .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.archrow .kindtag {
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}
	.archrow .btn {
		margin-left: auto;
	}
	.archempty {
		padding: var(--space-2) 0 var(--space-3);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
</style>
