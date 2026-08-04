<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import { GUEST_PRINCIPAL_ID } from '$lib/constants';
	import Icon from '$lib/components/Icon.svelte';
	import LabelChip from '$lib/components/LabelChip.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import VisibilityPicker from '$lib/components/VisibilityPicker.svelte';
	import { isoDate, isoDateTime } from '$lib/format';
	import type { CardView, LabelView, LinkedDocView, PrincipalView, Visibility } from '$lib/types';

	/**
	 * The card's metadata rail — identical whether the card is open as an
	 * overlay over a board or at its own URL. Both surfaces render this, so a
	 * capability can never exist on one and be missing from the other.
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
		/** The overlay is narrower and drops the more destructive actions. */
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
		 * board — detaching or archiving. The overlay closes rather than sitting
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
	// Deactivated agents stay in `principals` — their name still has to render on
	// everything they already did — but they cannot be given new work, so they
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

	const detach = () =>
		runAndLeave(
			() => api.post(`/cards/${card.id}/detach`),
			'Could not take the card off its board'
		);

	const archive = () =>
		runAndLeave(() => api.post(`/cards/${card.id}/archive`), 'Could not archive the card');

	const creator = $derived(principals[card.createdBy]);
</script>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Assignees</div>
	{#each assignees as assignee (assignee.id)}
		<div class="prline">
			<Principal principal={assignee} me={assignee.id === me?.id} />
			<span class="nm">{assignee.displayName}</span>
			{#if assignee.kind === 'agent'}<span class="kind">agent</span>{/if}
		</div>
	{:else}
		{#if !canMutateMeta}<div class="val" style="color:var(--ink-3)">Nobody yet</div>{/if}
	{/each}

	{#if canMutateMeta}
		<Menu bind:open={assignOpen}>
			{#snippet trigger({ toggle })}
				<button class="btn btn--sm btn--ghost" style="margin-left:-8px" onclick={toggle}>
					<Icon name="plus" /> Assign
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
						<span class="sp" style="flex:1"></span><Icon name="check" />
					{/if}
				</button>
			{/each}
		</Menu>
	{/if}
</div>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Labels</div>
	<div class="wrap-h">
		{#each cardLabels as label (label.id)}
			<LabelChip {label} />
		{:else}
			{#if !canMutateMeta}<span class="val" style="color:var(--ink-3)">None</span>{/if}
		{/each}
		{#if canMutateMeta}
			<Menu bind:open={labelOpen}>
				{#snippet trigger({ toggle })}
					<button class="btn btn--sm btn--ghost" style="padding:3px 6px" onclick={toggle}>
						<Icon name="plus" label="Add a label" />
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
					<a href={routes.labels()}>Create the first label</a>
				{/each}
			</Menu>
		{/if}
	</div>
</div>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Documents</div>
	{#each linkedDocs as linked (linked.id)}
		<a class="doclink" href={routes.doc(linked.id)}>
			<Icon name="doc" />
			<span class="nm">{linked.title ?? 'Untitled'}</span>
			{#if linked.visibility === 'public'}
				<Icon name="globe" label="Public" />
			{:else if linked.visibility === 'link-read' || linked.visibility === 'link-write'}
				<Icon name="link" label="Shared by link" />
			{/if}
		</a>
	{:else}
		{#if !canMutateMeta}<span class="val" style="color:var(--ink-3)">None</span>{/if}
	{/each}

	{#if canMutateMeta}
		<Menu bind:open={linkOpen}>
			{#snippet trigger({ toggle })}
				<button class="btn btn--sm btn--ghost" style="margin-left:-8px" onclick={toggle}>
					<Icon name="plus" /> Link a document
				</button>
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
						<span class="sp" style="flex:1"></span><Icon name="check" />
					{/if}
				</button>
			{:else}
				<a href={routes.docs()}>Create the first document</a>
			{/each}
		</Menu>
	{/if}
</div>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Due</div>
	{#if canMutateMeta}
		<input
			class="input"
			type="date"
			value={card.dueAt ? isoDate(card.dueAt) : ''}
			onchange={(e) => setDue(e.currentTarget.value)}
			aria-label="Due date"
		/>
	{:else}
		<div class="val val--mono">{card.dueAt ? isoDate(card.dueAt) : '—'}</div>
	{/if}
</div>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Sharing</div>
	<VisibilityPicker
		visibility={card.visibility}
		{canAdminister}
		onchange={setVisibility}
		resourcePath="/cards/{card.id}"
	/>
</div>

<div class="side-grp">
	<div class="sectlabel" style="margin:0">Created</div>
	<div class="val val--mono">{isoDateTime(card.createdAt)}</div>
	{#if creator}<div class="val" style="color:var(--ink-2)">by {creator.displayName}</div>{/if}
</div>

{#if canAdminister}
	<div class="side-grp" style="padding-top:var(--space-4);border-top:1px solid var(--line)">
		{#if card.boardId}
			<button
				class="btn btn--sm btn--ghost"
				style="justify-content:flex-start;margin-left:-8px"
				disabled={busy}
				onclick={detach}
			>
				<Icon name="detach" /> Detach from board
			</button>
		{/if}
		<button
			class="btn btn--sm btn--ghost"
			style="justify-content:flex-start;margin-left:-8px"
			disabled={busy}
			onclick={archive}
		>
			<Icon name="archive" /> Archive
		</button>
		{#if !compact}
			<!-- The mockup also offered "Delete card". There is deliberately no
			     delete in the service layer or the REST API — a card is archived,
			     and the activity log outlives it. Rendering a button that cannot
			     work would be worse than not offering it. -->
			<p class="vis-hint" style="margin-top:var(--space-2)">
				Archiving hides the card everywhere but keeps its history. There is no delete.
			</p>
		{/if}
	</div>
{/if}

<style>
	.vis-hint {
		font-size: var(--text-sm);
		color: var(--ink-3);
		line-height: var(--leading-ui);
		text-wrap: pretty;
	}
	.side-grp :global(.menu button) {
		white-space: nowrap;
	}
	.doclink {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-sm);
		color: var(--ink);
		text-decoration: none;
	}
	/* Icon.svelte emits an unsized svg; this container must size it. */
	.doclink :global(svg) {
		width: 14px;
		height: 14px;
		flex: 0 0 auto;
		color: var(--ink-3);
	}
	.doclink:hover .nm {
		text-decoration: underline;
	}
	.doclink .nm {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
</style>
