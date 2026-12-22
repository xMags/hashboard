<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import { GUEST_PRINCIPAL_ID } from '$lib/constants';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import ShareMenu from '$lib/components/ShareMenu.svelte';
	import { dueLabel, isoDate, longDate } from '$lib/format';
	import type { CardView, LabelView, LinkedDocView, PrincipalView, Visibility } from '$lib/types';

	/**
	 * The card's details, identical whether the card is open as an overlay over
	 * a board or at its own URL. Both surfaces render this, so a capability can
	 * never exist on one and be missing from the other. Only the arrangement
	 * differs: a rail beside the page, a strip across the overlay (`compact`).
	 */
	let {
		card,
		labels,
		principals,
		me,
		canWrite,
		canAdminister,
		linkedDocs,
		linkableDocs,
		compact = false,
		refresh = invalidateAll,
		onleave
	}: {
		card: CardView;
		labels: Record<string, LabelView>;
		principals: Record<string, PrincipalView>;
		/** Null for an anonymous share-link visitor. */
		me: PrincipalView | null;
		/** Content-level edits (title, due, labels, links) need write. */
		canWrite: boolean;
		/** Visibility flips and archival are creator-household only. */
		canAdminister: boolean;
		linkedDocs: LinkedDocView[];
		linkableDocs: Array<{ id: string; title: string }>;
		/** The overlay's form: a strip across the top, without the archive hint. */
		compact?: boolean;
		/**
		 * Re-read the card after a mutation. See the same prop on CardBody: the
		 * default suits the card's own URL, and the board's overlay must pass a
		 * refresh that does not navigate, because navigating resets the
		 * `page.state` the overlay is rendered from.
		 */
		refresh?: () => Promise<void>;
		/**
		 * Called instead of `refresh` when the action takes the card off this
		 * board: detaching or archiving. The overlay closes rather than sitting
		 * over a board the card has just left; at the card's own URL there is
		 * nothing to leave, so this stays undefined and the page refreshes.
		 */
		onleave?: () => void;
	} = $props();

	let assignOpen = $state(false);
	let labelOpen = $state(false);
	let linkOpen = $state(false);
	let busy = $state(false);

	const linkedDocIds = $derived(new Set(linkedDocs.map((d) => d.id)));

	const assignees = $derived(
		card.assigneeIds.flatMap((id) => (principals[id] ? [principals[id]] : []))
	);
	const cardLabels = $derived(card.labelIds.flatMap((id) => (labels[id] ? [labels[id]] : [])));
	// Deactivated agents stay in `principals` (their name still has to render on
	// everything they already did), but they cannot be given new work, so they
	// are not offered here. One already assigned when it was deactivated is
	// impossible: deactivating takes it off every card. Guest is the anonymous
	// stand-in and can never be assigned (the service refuses it too).
	const assignable = $derived(
		Object.values(principals)
			.filter((p) => !p.disabled && p.id !== GUEST_PRINCIPAL_ID)
			.sort((a, b) => a.displayName.localeCompare(b.displayName))
	);

	// Assign/label/link/due mutations are signed-in write affordances: their
	// endpoints sit outside the anonymous allowlist, so Guest would only 401.
	const canMutateMeta = $derived(canWrite && me !== null);
	const allLabels = $derived(Object.values(labels).sort((a, b) => a.name.localeCompare(b.name)));

	async function run(action: () => Promise<unknown>, failure: string) {
		if (busy) return;
		busy = true;
		const ok = await attempt(action, failure);
		busy = false;
		if (ok) await refresh();
	}

	/** As `run`, for the two actions that end the card's membership of a board. */
	async function runAndLeave(action: () => Promise<unknown>, failure: string) {
		if (busy) return;
		busy = true;
		const ok = await attempt(action, failure);
		busy = false;
		if (!ok) return;
		if (onleave) onleave();
		else await refresh();
	}

	const toggleAssignee = (principalId: string) =>
		run(
			() =>
				card.assigneeIds.includes(principalId)
					? api.delete(`/cards/${card.id}/assignees/${principalId}`)
					: // PUT on the nested resource, not POST to the collection:
						// assignment is idempotent, and the id is the URL, not a body.
						api.put(`/cards/${card.id}/assignees/${principalId}`),
			'Could not change the assignees'
		);

	const toggleLabel = (labelId: string) =>
		run(
			() =>
				card.labelIds.includes(labelId)
					? api.delete(`/cards/${card.id}/labels/${labelId}`)
					: api.put(`/cards/${card.id}/labels/${labelId}`),
			'Could not change the labels'
		);

	const toggleDocLink = (docId: string) =>
		run(
			() =>
				linkedDocIds.has(docId)
					? api.delete(`/cards/${card.id}/links/${docId}`)
					: api.put(`/cards/${card.id}/links/${docId}`),
			'Could not change the linked documents'
		);

	const setVisibility = (visibility: Visibility) =>
		run(() => api.patch(`/cards/${card.id}`, { visibility }), 'Could not change the visibility');

	const setDue = (value: string) =>
		run(
			() => api.patch(`/cards/${card.id}`, { dueAt: value ? new Date(value).toISOString() : null }),
			'Could not change the due date'
		);

	let confirmingDetach = $state(false);
	let confirmingArchive = $state(false);

	const detach = () =>
		runAndLeave(
			() => api.post(`/cards/${card.id}/detach`),
			'Could not take the card off its board'
		);

	const archive = () =>
		runAndLeave(() => api.post(`/cards/${card.id}/archive`), 'Could not archive the card');

	const creator = $derived(principals[card.createdBy]);
</script>

<div class="props" class:props--strip={compact}>
	<div class="prop">
		<span class="k">Assignees</span>
		<div class="v">
			{#each assignees as assignee (assignee.id)}
				<span class="who">
					<Principal principal={assignee} me={assignee.id === me?.id} />
					<span class="nm">{assignee.displayName}</span>
					{#if assignee.kind === 'agent'}<span class="kind">Agent</span>{/if}
				</span>
			{:else}
				{#if !canMutateMeta}<span class="none">Nobody</span>{/if}
			{/each}
			{#if canMutateMeta}
				<Menu bind:open={assignOpen}>
					{#snippet trigger({ toggle })}
						<button class="add" onclick={toggle}>
							<Icon name="plus" />{assignees.length ? '' : 'Assign'}
							{#if assignees.length}<span class="sr-only">Assign</span>{/if}
						</button>
					{/snippet}
					<div class="menu-label">Assign to</div>
					{#each assignable as principal (principal.id)}
						<button
							role="menuitemcheckbox"
							aria-checked={card.assigneeIds.includes(principal.id)}
							onclick={() => toggleAssignee(principal.id)}
						>
							<Principal {principal} me={principal.id === me?.id} />
							{principal.displayName}
							{#if card.assigneeIds.includes(principal.id)}
								<span style="flex:1"></span><Icon name="check" />
							{/if}
						</button>
					{/each}
				</Menu>
			{/if}
		</div>
	</div>

	<div class="prop">
		<span class="k">Labels</span>
		<div class="v v--wrap">
			{#each cardLabels as label (label.id)}
				<LabelChip {label} />
			{:else}
				{#if !canMutateMeta}<span class="none">None</span>{/if}
			{/each}
			{#if canMutateMeta}
				<Menu bind:open={labelOpen}>
					{#snippet trigger({ toggle })}
						<button class="add" onclick={toggle}>
							<Icon name="plus" />{cardLabels.length ? '' : 'Add'}
							{#if cardLabels.length}<span class="sr-only">Add a label</span>{/if}
						</button>
					{/snippet}
					<div class="menu-label">Labels</div>
					{#each allLabels as label (label.id)}
						<button
							role="menuitemcheckbox"
							aria-checked={card.labelIds.includes(label.id)}
							onclick={() => toggleLabel(label.id)}
						>
							<LabelChip {label} />
							{#if card.labelIds.includes(label.id)}
								<span style="flex:1"></span><Icon name="check" />
							{/if}
						</button>
					{:else}
						<a href={routes.settings()}>Create the first label</a>
					{/each}
				</Menu>
			{/if}
		</div>
	</div>

	<div class="prop">
		<span class="k">Due</span>
		<div class="v">
			{#if canMutateMeta}
				<input
					class="input input--bare"
					type="date"
					value={card.dueAt ? isoDate(card.dueAt) : ''}
					onchange={(e) => setDue(e.currentTarget.value)}
					aria-label="Due date"
				/>
			{:else}
				<span class:none={!card.dueAt}>{card.dueAt ? dueLabel(card.dueAt) : 'No date'}</span>
			{/if}
		</div>
	</div>

	<div class="prop">
		<span class="k">Documents</span>
		<div class="v v--col">
			{#each linkedDocs as linked (linked.id)}
				<a class="doclink" href={routes.doc(linked.id)}>
					<Icon name="doc" />
					<span class="nm">{linked.title ?? 'Untitled'}</span>
				</a>
			{:else}
				{#if !canMutateMeta}<span class="none">None</span>{/if}
			{/each}
			{#if canMutateMeta}
				<Menu bind:open={linkOpen}>
					{#snippet trigger({ toggle })}
						<button class="add" onclick={toggle}><Icon name="plus" />Link a document</button>
					{/snippet}
					<div class="menu-label">Link a document</div>
					{#each linkableDocs as doc (doc.id)}
						<button
							role="menuitemcheckbox"
							aria-checked={linkedDocIds.has(doc.id)}
							onclick={() => toggleDocLink(doc.id)}
						>
							<Icon name="doc" />
							{doc.title}
							{#if linkedDocIds.has(doc.id)}
								<span style="flex:1"></span><Icon name="check" />
							{/if}
						</button>
					{:else}
						<a href={routes.docs()}>Create the first document</a>
					{/each}
				</Menu>
			{/if}
		</div>
	</div>

	<div class="prop">
		<span class="k">Sharing</span>
		<div class="v">
			<ShareMenu
				visibility={card.visibility}
				{canAdminister}
				onchange={setVisibility}
				resourcePath="/cards/{card.id}"
				note="Placing a card on a board also shares it with everyone who can see the board."
			/>
		</div>
	</div>
</div>

<p class="created" class:created--strip={compact}>
	Created {longDate(card.createdAt)}{#if creator}&nbsp;by {creator.displayName}{/if}
</p>

{#if canAdminister}
	<div class="actions" class:actions--strip={compact}>
		{#if card.boardId}
			<button
				class="btn btn--sm btn--ghost"
				disabled={busy}
				onclick={() => (confirmingDetach = true)}
			>
				<Icon name="detach" /> Take off the board
			</button>
		{/if}
		<button
			class="btn btn--sm btn--ghost"
			disabled={busy}
			onclick={() => (confirmingArchive = true)}
		>
			<Icon name="archive" /> Archive
		</button>
		{#if !compact}
			<!-- There is deliberately no delete in the service layer or the API: a
			     card is archived, and its activity outlives it. -->
			<p class="hint">Archiving hides the card everywhere but keeps its history.</p>
		{/if}
	</div>
{/if}

<ConfirmDialog
	bind:open={confirmingDetach}
	title="Take off the board"
	confirmLabel="Take off"
	onconfirm={detach}
>
	<b>{card.title}</b> leaves its board and loses its place there. You can put it on a board again from
	the card's own page.
</ConfirmDialog>

<ConfirmDialog
	bind:open={confirmingArchive}
	title="Archive card"
	confirmLabel="Archive"
	onconfirm={archive}
>
	<b>{card.title}</b> is hidden everywhere. You can restore it from
	{card.boardId ? 'its board, under "Show archived"' : '"Archived" on Home'}.
</ConfirmDialog>

<style>
	.props {
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		background: var(--surface);
		padding: var(--space-1) var(--space-4);
	}
	.prop {
		display: grid;
		grid-template-columns: 84px minmax(0, 1fr);
		gap: var(--space-3);
		align-items: start;
		padding: 10px 0;
	}
	.prop + .prop {
		border-top: 1px solid var(--line-soft);
	}
	.k {
		font-size: var(--text-sm);
		color: var(--ink-3);
		line-height: 24px;
	}
	.v {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 6px;
		min-height: 24px;
		font-size: var(--text-base);
		color: var(--ink);
		min-width: 0;
	}
	.v--col {
		flex-direction: column;
		align-items: flex-start;
		gap: 4px;
	}
	.who {
		display: inline-flex;
		align-items: center;
		gap: 6px;
		min-width: 0;
		max-width: 100%;
	}
	.who .nm {
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.kind {
		font-size: var(--text-xs);
		color: var(--ink-3);
	}
	.none {
		color: var(--ink-3);
	}
	/* A quiet inline "add" affordance: text-sized, no box until hovered. */
	.add {
		display: inline-flex;
		align-items: center;
		gap: 4px;
		height: 24px;
		padding: 0 6px;
		margin-left: -6px;
		border: none;
		border-radius: var(--radius-xs);
		background: transparent;
		color: var(--ink-3);
		font: 400 var(--text-base) / 1 var(--font-ui);
		cursor: pointer;
	}
	.v--wrap .add,
	.who + .add {
		margin-left: 0;
	}
	.add:hover {
		background: var(--surface-2);
		color: var(--ink);
	}
	.add :global(svg) {
		width: 14px;
		height: 14px;
	}
	.input--bare {
		height: 24px;
		width: 100%;
		padding: 0 6px;
		margin-left: -7px;
		border-color: transparent;
		background: transparent;
	}
	.input--bare:hover {
		border-color: var(--line-control);
	}
	.doclink {
		display: flex;
		align-items: center;
		gap: 6px;
		max-width: 100%;
		color: var(--ink);
		text-decoration: none;
	}
	.doclink :global(svg) {
		width: 14px;
		height: 14px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.doclink:hover .nm {
		color: var(--accent);
	}
	.doclink .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.props :global(.menu button) {
		white-space: nowrap;
	}
	.created {
		margin: var(--space-3) var(--space-1) 0;
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.actions {
		display: flex;
		flex-direction: column;
		align-items: flex-start;
		margin-top: var(--space-4);
		padding-top: var(--space-3);
		border-top: 1px solid var(--line);
	}
	.actions .btn {
		margin-left: -8px;
	}
	.hint {
		margin-top: var(--space-1);
		font-size: var(--text-sm);
		color: var(--ink-3);
		text-wrap: pretty;
	}

	/* The strip: one box, the five details side by side with a rule between
	   them, each name above its value. Small screens keep the stacked rows. */
	@media (min-width: 801px) {
		.props--strip {
			flex: 1 0 100%;
			display: grid;
			grid-template-columns: repeat(2, minmax(0, 1.1fr)) minmax(148px, 0.9fr) minmax(0, 1.2fr) auto;
			padding: 0;
		}
		.props--strip .prop {
			grid-template-columns: minmax(0, 1fr);
			align-content: start;
			gap: 2px;
			padding: var(--space-2) var(--space-3) 10px;
		}
		.props--strip .prop + .prop {
			border-top: none;
			border-left: 1px solid var(--line);
		}
		.created--strip {
			margin: 0 var(--space-1);
		}
		.actions--strip {
			flex-direction: row;
			margin: 0;
			padding: 0;
			border-top: none;
		}
		.actions--strip .btn {
			margin-left: 0;
		}
	}
</style>
