<script lang="ts">
	import { goto } from '$app/navigation';
	import { routes } from '$lib/routes';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Empty from '$lib/components/Empty.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { compactAge, isoInstant } from '$lib/format';
	import type { Visibility } from '$lib/types';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let newOpen = $state(false);
	let title = $state('');
	let visibility = $state<Visibility>('private');
	let busy = $state(false);

	const VIS_OPTIONS: Array<{ value: Visibility; label: string }> = [
		{ value: 'private', label: 'Private' },
		{ value: 'link-read', label: 'Link — view' },
		{ value: 'link-write', label: 'Link — edit' },
		{ value: 'public', label: 'Public' }
	];

	async function create() {
		if (!title.trim() || busy) return;
		busy = true;
		let created: { id: string } | null = null;
		await attempt(async () => {
			created = await api.post<{ id: string }>('/docs', { title: title.trim(), visibility });
		}, 'Could not create the document');
		busy = false;
		if (!created) return;
		newOpen = false;
		title = '';
		await goto(routes.doc((created as { id: string }).id));
	}
</script>

<svelte:head><title>Documents — hashboard</title></svelte:head>

<div class="page page--settings">
	<div class="page-hd">
		<div>
			<h1>Documents</h1>
			<p>
				Specs, notes, runbooks — the things that are not tasks. A card's description is a document
				too; those live on their cards.
			</p>
		</div>
		<span class="sp"></span>
		<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
			<Icon name="plus" /> New document
		</button>
	</div>

	<div class="panel">
		{#if data.docs.length}
			<div class="rows">
				{#each data.docs as doc (doc.id)}
					<a class="row" href={routes.doc(doc.id)}>
						<svg class="ico"><use href="#i-doc" /></svg>
						<span style="min-width:0;flex:1">
							<span class="nm" style="display:block">{doc.title}</span>
							{#if doc.excerpt}<span class="sub">{doc.excerpt}</span>{/if}
						</span>
						{#if doc.visibility === 'public'}
							<span class="badge"><Icon name="globe" /> public</span>
						{:else if doc.visibility === 'link-read' || doc.visibility === 'link-write'}
							<span class="badge"><Icon name="link" /> link</span>
						{/if}
						<time class="data" datetime={isoInstant(doc.updatedAt)}>
							v{doc.version} · {compactAge(doc.updatedAt)}
						</time>
					</a>
				{/each}
			</div>
		{:else}
			<Empty heading="No documents yet">
				A document is a first-class object, not a task pretending to be one. Every one gets a
				version, a revision history and its own <code class="tag-mono">.md</code> URL.
				{#snippet action()}
					<button class="btn btn--sm btn--primary" onclick={() => (newOpen = true)}>
						<Icon name="plus" /> New document
					</button>
				{/snippet}
			</Empty>
		{/if}
	</div>
</div>

<Dialog bind:open={newOpen} title="New document" onsubmit={create}>
	<div class="field">
		<label for="doc-title">Title</label>
		<input
			class="input"
			id="doc-title"
			bind:value={title}
			data-autofocus
			placeholder="Rendition contract"
		/>
	</div>
	<div class="field">
		<span id="doc-vis-label">Visibility</span>
		<div
			class="seg"
			style="align-self:flex-start;border-radius:var(--radius-md)"
			role="group"
			aria-labelledby="doc-vis-label"
		>
			{#each VIS_OPTIONS as option (option.value)}
				<button
					aria-pressed={visibility === option.value}
					style="border-radius:var(--radius-sm)"
					onclick={() => (visibility = option.value)}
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
		<button class="btn btn--sm" onclick={() => (newOpen = false)}>Cancel</button>
		<button class="btn btn--sm btn--primary" disabled={!title.trim() || busy} onclick={create}>
			Create document
		</button>
	{/snippet}
</Dialog>
