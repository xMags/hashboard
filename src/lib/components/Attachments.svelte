<script lang="ts">
	import { api, ApiError } from '$lib/api';
	import Icon from '$lib/components/Icon.svelte';
	import { fileSize } from '$lib/format';
	import { toasts } from '$lib/toast.svelte';
	import type { AttachmentView, PrincipalView } from '$lib/types';

	/**
	 * The files hanging off a card or a document.
	 *
	 * One component for both because the endpoints differ only in their subject
	 * segment — the caller passes the path, so a capability cannot exist on the
	 * card surface and be missing from the document one.
	 *
	 * The drop zone is the whole panel rather than a separate dashed box: an
	 * empty list already reads as a target, and a box that only appears when
	 * there is nothing to show is a second layout to get right.
	 */
	let {
		attachments,
		principals,
		me,
		canWrite = true,
		/** e.g. `/cards/<id>/attachments` — the collection this uploads into. */
		endpoint,
		refresh
	}: {
		attachments: AttachmentView[];
		principals: Record<string, PrincipalView>;
		/** Null for an anonymous share-link visitor. */
		me: PrincipalView | null;
		canWrite?: boolean;
		endpoint: string;
		refresh: () => Promise<void>;
	} = $props();

	let input = $state<HTMLInputElement | null>(null);
	let dragging = $state(false);
	let busy = $state(false);
	/** Names currently on the wire, so the list can show them before they exist. */
	let uploading = $state<string[]>([]);

	// Anonymous visitors CAN upload to a link-write subject — the endpoint is on
	// the anonymous allowlist — so this deliberately does not require `me`, unlike
	// the assign/label affordances in the metadata rail.
	const canUpload = $derived(canWrite);

	async function send(files: FileList | File[]) {
		const list = Array.from(files);
		if (!list.length || busy) return;
		busy = true;
		uploading = list.map((f) => f.name);
		try {
			// Sequential, not Promise.all: a card with ten files dropped at once
			// would otherwise open ten concurrent uploads against a single-process
			// server, and the failure of one would be hard to attribute.
			for (const file of list) {
				try {
					await api.upload(endpoint, file);
				} catch (error) {
					const detail = error instanceof ApiError ? error.message : 'the server did not respond';
					toasts.push(`Could not upload ${file.name} — ${detail}`);
				}
				uploading = uploading.slice(1);
			}
			await refresh();
		} finally {
			uploading = [];
			busy = false;
		}
	}

	async function remove(attachment: AttachmentView) {
		if (busy) return;
		busy = true;
		try {
			await api.delete(`/attachments/${attachment.id}`);
			await refresh();
		} catch (error) {
			const detail = error instanceof ApiError ? error.message : 'the server did not respond';
			toasts.push(`Could not remove ${attachment.filename} — ${detail}`);
		} finally {
			busy = false;
		}
	}

	function onDrop(event: DragEvent) {
		event.preventDefault();
		dragging = false;
		if (!canUpload) return;
		const files = event.dataTransfer?.files;
		if (files?.length) send(files);
	}

	function onDragOver(event: DragEvent) {
		if (!canUpload) return;
		// Both preventDefaults are required: without the dragover one the browser
		// navigates to the dropped file instead of firing `drop`.
		event.preventDefault();
		dragging = true;
	}

	/** Only the uploader's household may remove — the server decides for real. */
	function canRemove(attachment: AttachmentView): boolean {
		return me !== null && attachment.createdBy === me.id;
	}
</script>

<!-- The drop target is the panel itself. Suppressed rather than given an
     interactive role: dropping is a pointer-only convenience with full keyboard
     parity in the button below, and labelling this a button would announce an
     activatable control to a screen reader that keyboard cannot activate.
     The svelte-ignore must sit alone — everything after the rule name on that
     line is parsed as further rule names, which is why the reason is up here. -->
<!-- svelte-ignore a11y_no_static_element_interactions -->
<div
	class="files"
	class:files--over={dragging}
	ondrop={onDrop}
	ondragover={onDragOver}
	ondragleave={() => (dragging = false)}
>
	{#each attachments as file (file.id)}
		<div class="file">
			{#if file.isImage}
				<!-- `external` on both links here: /attachments/<id> is an ENDPOINT,
				     not a page — the client router cannot navigate to it, so the link
				     must force a real navigation. Same rule routes.ts states for
				     /api/*, /llms.txt and the .md renditions. -->
				<a class="thumb" href={file.url} target="_blank" rel="external noopener noreferrer">
					<!-- The alt is the filename: it is the only description anyone gave
					     this image, and an empty alt would hide it from a screen reader
					     entirely rather than describing it briefly. -->
					<img src={file.url} alt={file.filename} loading="lazy" />
				</a>
			{:else}
				<span class="thumb thumb--icon"><Icon name="doc" /></span>
			{/if}
			<div class="meta">
				<!-- `download` asks the browser to save rather than navigate, which
				     matters for the types served inline (images): clicking the name
				     should get you the file, not a tab containing it. -->
				<a class="nm" href={file.url} download={file.filename} rel="external">{file.filename}</a>
				<span class="sub">
					{fileSize(file.size)}
					{#if principals[file.createdBy]}
						· {principals[file.createdBy].displayName}
					{/if}
				</span>
			</div>
			{#if canRemove(file)}
				<button
					class="btn btn--sm btn--ghost"
					disabled={busy}
					title="Remove {file.filename}"
					onclick={() => remove(file)}
				>
					<Icon name="trash" label="Remove {file.filename}" />
				</button>
			{/if}
		</div>
	{/each}

	{#each uploading as name (name)}
		<div class="file file--pending">
			<span class="thumb thumb--icon"><Icon name="clip" /></span>
			<div class="meta">
				<span class="nm">{name}</span>
				<span class="sub">Uploading…</span>
			</div>
		</div>
	{/each}

	{#if canUpload}
		<input
			bind:this={input}
			type="file"
			multiple
			hidden
			onchange={(event) => {
				const files = event.currentTarget.files;
				if (files?.length) send(files);
				// Cleared so re-picking the SAME file fires `change` again.
				event.currentTarget.value = '';
			}}
		/>
		<button class="btn btn--sm add" disabled={busy} onclick={() => input?.click()}>
			<Icon name="clip" /> Attach a file
			<span class="hint">or drop one here</span>
		</button>
	{:else if attachments.length === 0}
		<p class="empty">No files attached.</p>
	{/if}
</div>

<style>
	.files {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		border-radius: var(--radius-md);
		/* Transparent rather than absent, so the border appearing on drag does not
		   reflow everything below it by two pixels. */
		border: 1px dashed transparent;
		transition:
			border-color 0.12s ease,
			background 0.12s ease;
	}
	.files--over {
		border-color: var(--accent);
		background: var(--accent-wash, transparent);
	}
	.file {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		min-width: 0;
	}
	.thumb {
		flex: none;
		width: 40px;
		height: 40px;
		border-radius: var(--radius-sm);
		overflow: hidden;
		display: grid;
		place-items: center;
		background: var(--surface-2);
		color: var(--ink-3);
	}
	.thumb img {
		width: 100%;
		height: 100%;
		object-fit: cover;
		display: block;
	}
	/* app.css sizes icons per CONTEXT (`.btn svg`, `.badge svg`, …) and nothing
	   there matches a bare tile, so without this the svg takes the 300×150
	   default for a replaced element with no intrinsic size and gets clipped
	   into a dark smear. `:global` because the svg belongs to Icon.svelte, so
	   this component's scoping attribute is never on it. */
	.thumb--icon :global(svg) {
		width: 18px;
		height: 18px;
	}
	.meta {
		display: flex;
		flex-direction: column;
		min-width: 0;
		flex: 1;
	}
	.nm {
		font-size: var(--text-sm);
		color: var(--ink);
		text-decoration: none;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a.nm:hover {
		text-decoration: underline;
	}
	.sub {
		font-size: var(--text-xs);
		color: var(--ink-3);
		font-family: var(--font-mono);
	}
	.file--pending {
		opacity: 0.6;
	}
	.add {
		align-self: flex-start;
	}
	.hint {
		color: var(--ink-3);
		font-weight: 400;
	}
	@media (max-width: 560px) {
		/* The instruction is for a pointer; a touch user has nothing to drop. */
		.hint {
			display: none;
		}
	}
	.empty {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
</style>
