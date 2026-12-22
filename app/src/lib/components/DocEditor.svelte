<script lang="ts">
	import { api, ApiError, reportFailure } from '$lib/api';
	import { attachmentUrl, isImageContentType } from '$lib/constants';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Prose from '$lib/components/Prose.svelte';
	import { createEditor, type EditorHandle } from '$lib/editor';
	import type { OutlineEntry } from '$lib/markdown/render';
	import { initialSaveState, type SaveStateValue } from '$lib/save-state';
	import type { DocView, PrincipalView } from '$lib/types';
	import { onDestroy, untrack } from 'svelte';

	/**
	 * A document, live.
	 *
	 * Single pane, not a source/preview split: a split halves the reading width
	 * and treats markdown as source code, but here the document IS the artifact.
	 * Markdown is the input LANGUAGE (typing `## ` makes a heading) and the
	 * model serialises back to markdown on every save, so `docs.content` stays
	 * exactly what the `.md` rendition serves.
	 *
	 * The same component backs a card's description and a standalone document,
	 * because they are the same row in the same table with a different `kind`.
	 *
	 * The save state is published rather than rendered here: the design puts the
	 * indicator in the document toolbar, and a card has no toolbar at all.
	 *
	 * `mode` swaps the rich surface for a plain-markdown textarea. Same
	 * document, same autosave pipeline, same conflict handling; only the
	 * surface differs. It exists because the rich editor cannot express
	 * everything markdown can (a table is read-only, and some caret positions
	 * are awkward to reach), and because agents write markdown: seeing the
	 * actual bytes is sometimes the point. The toggle is the parent's to
	 * render, since only the parent knows where its toolbar is.
	 */
	let {
		doc,
		editable = true,
		placeholder = 'Write something…',
		principals = {},
		attachTo,
		mode = $bindable('rich'),
		save = $bindable(initialSaveState(doc.version)),
		onsaved,
		onattached,
		onoutline
	}: {
		doc: DocView;
		editable?: boolean;
		placeholder?: string;
		principals?: Record<string, PrincipalView>;
		/**
		 * Where a pasted or dropped file is stored: a card, or a standalone
		 * document. Note this is NOT always `doc`: a card description's files
		 * belong to the CARD (the service refuses a card doc as a subject), so
		 * CardBody passes the card even though the editor is showing its doc.
		 * Omitted where nothing may be attached, which disables the paste path.
		 */
		attachTo?: { cardId: string } | { docId: string };
		mode?: 'rich' | 'markdown';
		save?: SaveStateValue;
		onsaved?: (version: number) => void;
		/** A file was attached from inside the prose; the list outside is stale. */
		onattached?: () => void;
		/**
		 * The live heading list, whenever it changes. Published rather than
		 * rendered for the same reason as the save state: the outline rail is the
		 * document page's furniture, and a card has no rail at all.
		 */
		onoutline?: (outline: OutlineEntry[]) => void;
	} = $props();

	/**
	 * Autosave pacing.
	 *
	 * `IDLE_MS` is how long the editor waits after the last keystroke. It has to
	 * clear a mid-sentence THINKING pause, not just the gap between two
	 * characters; at 900ms it did not, so writing a single sentence produced a
	 * save every time the author paused to choose a word. That is not merely
	 * chatty: every accepted save increments `docs.version` and appends a row to
	 * `doc_revisions`, so a paragraph turned into a dozen versions and a
	 * revision history made of keystroke batches. `version` is also what agents
	 * round-trip as `baseVersion`, so churning it makes their reads go stale for
	 * no reason and manufactures 409s.
	 *
	 * `MAX_WAIT_MS` is the ceiling. A pure debounce never fires while someone
	 * keeps typing, so an uninterrupted burst would sit unsaved indefinitely;
	 * this guarantees a write at least this often while work is outstanding.
	 *
	 * Neither number is load-bearing for correctness: leaving the editor
	 * flushes immediately (see `flush`), and the versioned 409 is what actually
	 * protects concurrent edits. They only decide how coarse a version is.
	 */
	const IDLE_MS = 2500;
	const MAX_WAIT_MS = 20000;
	const RETRY_MS = 4000;

	let root = $state<HTMLDivElement | null>(null);
	let mount = $state<HTMLDivElement | null>(null);
	let editor: EditorHandle | null = null;
	/** The markdown-mode textarea's content. Kept in step with the rich
	 *  surface by the mode-switch effect and by everything that calls
	 *  `editor.setMarkdown`; the two surfaces never exist at the same time. */
	let sourceText = $state('');

	let theirContent = $state<string | null>(null);
	let conflictAuthor = $state<string | null>(null);
	let compareOpen = $state(false);
	let confirmingOverwrite = $state(false);
	let confirmingDiscard = $state(false);

	/** Set only by a transaction that changed the document. See createEditor. */
	let dirty = $state(false);
	/** The unsaved markdown. Reactive because the Compare dialog renders it. */
	let pending = $state<string | null>(null);
	let timer: ReturnType<typeof setTimeout> | undefined;
	/** When the current run of unsaved changes began, for the MAX_WAIT ceiling. */
	let dirtySince: number | null = null;
	/**
	 * A save is on the wire.
	 *
	 * Only ONE may be in flight at a time. Two overlapping saves both carry the
	 * `baseVersion` read before either was sent, so the second is guaranteed to
	 * be stale by the time it lands and comes back a 409, a conflict the editor
	 * manufactured against itself, with no second author anywhere near it.
	 */
	let inFlight = false;

	/**
	 * Debounce on idle, with a ceiling.
	 *
	 * Each keystroke pushes the save out by `IDLE_MS`, but never past
	 * `MAX_WAIT_MS` from the last dispatch, so a pause saves promptly and a
	 * long burst still gets written periodically.
	 */
	function schedule() {
		// Nothing to do: whatever is in flight will schedule the follow-up once
		// it knows the version it produced.
		if (inFlight) return;
		const now = Date.now();
		dirtySince ??= now;
		const remaining = MAX_WAIT_MS - (now - dirtySince);
		clearTimeout(timer);
		timer = setTimeout(persist, Math.max(0, Math.min(IDLE_MS, remaining)));
	}

	/**
	 * Write now rather than waiting out the debounce.
	 *
	 * Called when the author leaves the editor or the tab goes away, the two
	 * moments where a pending change would otherwise be at risk. This is what
	 * makes a long `IDLE_MS` safe: the wait only ever happens while the author
	 * is still sitting in the document.
	 */
	async function flush() {
		// ProseMirror observes DOM mutations through a MutationObserver, whose
		// callback is a microtask, so a character typed immediately before the
		// blur has NOT reached `pending` yet at this point. Yielding once lets
		// that callback run first. Without it, the last keystroke before leaving
		// the editor is the one that gets dropped.
		await Promise.resolve();
		if (pending === null || save.status === 'conflict') return;
		clearTimeout(timer);
		await persist();
	}

	/**
	 * The document as this component last knew it, seeded from the stored
	 * content, then updated by every keystroke, adoption and conflict
	 * resolution. This exists because neither of the obvious candidates is
	 * right once a save has happened: `pending` goes null on a successful
	 * save, and `doc.content` is the PAGE's data, stale until something
	 * invalidates it. `latest` is what a surface shows when it (re)appears,
	 * which is what makes the mode switch safe at any moment. Plain variable,
	 * not $state: it is read only at those moments, never rendered.
	 */
	let latest = untrack(() => doc.content);

	/** A change on either surface: remember it, tell the world, queue a save. */
	function noteChange(markdown: string) {
		latest = markdown;
		pending = markdown;
		dirty = true;
		// `unsaved`, not `saving`; nothing is in flight yet.
		if (save.status !== 'conflict') save = { ...save, status: 'unsaved' };
		publishOutline();
		schedule();
	}

	/**
	 * Hand the current heading list up.
	 *
	 * Called on every change rather than on every save: an outline that only
	 * caught up when autosave landed would spend most of a writing session
	 * describing the document as it was a few seconds ago. Called from the three
	 * other places the document is replaced wholesale too (adopting a newer
	 * server version, discarding a draft, and mounting) because those go through
	 * `setMarkdown`, which resets the state rather than dispatching a transaction,
	 * so no `onChange` ever fires for them.
	 *
	 * The markdown surface publishes nothing: there is no editor to read, and the
	 * page hides the rail over it anyway.
	 */
	function publishOutline() {
		if (editor) onoutline?.(editor.getOutline());
	}

	/**
	 * Store a file the author pasted or dropped into the prose.
	 *
	 * The insertion itself is the editor's job (see editor/index.ts); this only
	 * puts the bytes somewhere and reports where they went. Returning null means
	 * "failed, already surfaced"; the toast is raised here because this is the
	 * layer that knows the filename.
	 */
	async function uploadAttachment(file: File) {
		if (!attachTo) return null;
		const endpoint =
			'cardId' in attachTo
				? `/cards/${attachTo.cardId}/attachments`
				: `/docs/${attachTo.docId}/attachments`;
		try {
			const stored = await api.upload<{ id: string; filename: string; contentType: string }>(
				endpoint,
				file
			);
			// The list beside the editor is now stale; it is server-rendered page
			// data, and this upload happened outside it.
			onattached?.();
			return {
				url: attachmentUrl(stored.id),
				filename: stored.filename,
				isImage: isImageContentType(stored.contentType)
			};
		} catch (error) {
			reportFailure(`Could not attach ${file.name}`, error);
			return null;
		}
	}

	$effect(() => {
		if (!mount) return;
		// `mount` is deliberately the ONLY dependency: the editor's lifetime is
		// its surface's. Everything else is read untracked (content updates go
		// through the adoption effect below, editable through setEditable)
		// because re-running this effect means destroying the editor, and with
		// it the caret, the selection and the undo history.
		const handle = createEditor({
			mount,
			content: latest,
			editable: untrack(() => editable),
			placeholderText: untrack(() => placeholder),
			onChange: noteChange,
			// Only when there is something to attach to. Without this the handler
			// would claim the paste and then fail on every file.
			onUpload: untrack(() => attachTo) ? uploadAttachment : undefined
		});
		editor = handle;
		// The rail is server-rendered from the last save until this fires, which
		// is also what it falls back to whenever the rich surface is not up.
		onoutline?.(handle.getOutline());
		return () => {
			handle.destroy();
			editor = null;
		};
	});

	/**
	 * Entering markdown mode seeds the textarea with the current document.
	 * When nothing has been edited yet this is the stored bytes verbatim,
	 * which is half the point of the mode. The editor needs no counterpart on
	 * the way back: recreating it (the mount effect above) reads `latest`
	 * itself.
	 */
	$effect(() => {
		if (mode !== 'markdown') return;
		sourceText = latest;
	});

	$effect(() => {
		editor?.setEditable(editable);
	});

	/**
	 * Flush on the way out.
	 *
	 * `focusout` covers clicking away from the editor, and is filtered so moving
	 * focus WITHIN it (into a task checkbox, say) is not treated as leaving.
	 * `visibilitychange` and `pagehide` cover switching tabs, closing one, and
	 * the mobile case where a backgrounded tab may never get a chance to run
	 * timers again.
	 *
	 * Listening on the wrapper rather than the ProseMirror mount so the
	 * markdown textarea gets the same treatment, including the mode switch
	 * itself, where focus leaves one surface for a toolbar button.
	 */
	$effect(() => {
		if (!root) return;
		const node = root;

		const onFocusOut = (event: FocusEvent) => {
			const next = event.relatedTarget as Node | null;
			if (next && node.contains(next)) return;
			flush();
		};
		const onHide = () => {
			if (document.visibilityState === 'hidden') flush();
		};

		node.addEventListener('focusout', onFocusOut);
		document.addEventListener('visibilitychange', onHide);
		addEventListener('pagehide', flush);
		return () => {
			node.removeEventListener('focusout', onFocusOut);
			document.removeEventListener('visibilitychange', onHide);
			removeEventListener('pagehide', flush);
		};
	});

	/**
	 * Adopt a newer server version, but never over unsaved work.
	 *
	 * The page reloads its data after any mutation (a label added, a comment
	 * posted), which re-runs this. Replacing the document while someone is mid
	 * sentence would destroy exactly the work the version check exists to
	 * protect, so a dirty editor keeps what it has and lets autosave resolve it.
	 */
	$effect(() => {
		if (dirty || save.status === 'conflict') return;
		if (doc.version <= save.version) return;
		// Whichever surface is up adopts the newer content; the version moves
		// either way, so the next save carries a truthful baseVersion.
		editor?.setMarkdown(doc.content);
		latest = doc.content;
		sourceText = doc.content;
		save = { ...save, version: doc.version };
		publishOutline();
	});

	onDestroy(() => clearTimeout(timer));

	async function persist() {
		if (pending === null || !editable || inFlight) return;
		const content = pending;
		const baseVersion = save.version;
		inFlight = true;
		// The ceiling is measured from DISPATCH, not from the response. Leaving
		// it anchored to the first unsaved keystroke makes `remaining` go
		// negative the moment a ceiling-triggered save is sent, so every
		// subsequent keystroke schedules a zero-delay save.
		dirtySince = Date.now();
		clearTimeout(timer);
		save = { ...save, status: 'saving' };

		/** Set when the follow-up must NOT be scheduled: the draft is blocked. */
		let blocked = false;
		try {
			const saved = await api.put<{ version: number }>(`/docs/${doc.id}`, {
				baseVersion,
				content
			});
			// Anything typed while the request was in flight is still unsaved, so
			// the editor must not claim otherwise.
			const typedDuringFlight = pending !== content;
			if (!typedDuringFlight) {
				pending = null;
				dirty = false;
				dirtySince = null;
			}
			save = {
				status: typedDuringFlight ? 'unsaved' : 'saved',
				version: saved.version,
				at: new Date().toTimeString().slice(0, 5),
				conflictVersion: null
			};
			onsaved?.(saved.version);
		} catch (error) {
			blocked = true;
			if (error instanceof ApiError && error.status === 409) {
				// Someone else saved between our read and our write. This is the
				// one screen allowed to go magenta: the draft really is at risk,
				// and it stays put until the author resolves it.
				save = { ...save, status: 'conflict', conflictVersion: error.currentVersion ?? null };
				await loadTheirs();
			} else {
				save = { ...save, status: 'error' };
				// Keep a finished edit from being stranded by a transient failure.
				clearTimeout(timer);
				timer = setTimeout(persist, RETRY_MS);
			}
		} finally {
			inFlight = false;
		}

		// Scheduled only once the wire is clear and the new version is known, so
		// the follow-up carries a fresh baseVersion instead of racing this one.
		if (!blocked && pending !== null) schedule();
	}

	/** Fetch what is actually stored, so "Compare" has something to show. */
	async function loadTheirs() {
		try {
			const current = await api.get<DocView>(`/docs/${doc.id}`);
			theirContent = current.content;
			conflictAuthor = principals[current.updatedBy]?.displayName ?? null;
			save = { ...save, conflictVersion: current.version };
		} catch {
			theirContent = null;
		}
	}

	// The comparison closes first: a click in a dialog above it would count as
	// a click outside it anyway.
	function askToOverwrite() {
		compareOpen = false;
		confirmingOverwrite = true;
	}

	function askToDiscard() {
		compareOpen = false;
		confirmingDiscard = true;
	}

	/** Take our draft and write it over theirs, at their version. */
	async function overwrite() {
		if (save.conflictVersion === null || pending === null) return;
		save = { ...save, version: save.conflictVersion, status: 'saving' };
		await persist();
	}

	/** Abandon our draft and adopt theirs. */
	function discard() {
		if (theirContent === null) return;
		editor?.setMarkdown(theirContent);
		latest = theirContent;
		sourceText = theirContent;
		publishOutline();
		clearTimeout(timer);
		pending = null;
		dirty = false;
		dirtySince = null;
		save = {
			status: 'saved',
			version: save.conflictVersion ?? save.version,
			at: save.at,
			conflictVersion: null
		};
	}
</script>

{#if save.status === 'conflict'}
	<!-- The 409. The only banner in this design permitted the alert hue,
	     because this is the one case where something really is at risk. -->
	<div class="alert alert--danger" style="margin-bottom:var(--space-6)">
		<Icon name="warn" />
		<div style="flex:1">
			<strong>Someone saved while you were editing</strong>
			<span>
				{#if conflictAuthor}<b style="color:var(--ink);font-weight:500">{conflictAuthor}</b
					>{:else}Someone{/if}
				saved <code class="tag-mono">v{save.conflictVersion}</code>. Your draft is based on
				<code class="tag-mono">v{save.version}</code>, so it was not written.
			</span>
		</div>
		<div style="display:flex;gap:var(--space-2);align-items:flex-start">
			<button class="btn btn--sm" onclick={() => (compareOpen = true)}>Compare</button>
			<button class="btn btn--sm btn--danger" onclick={askToOverwrite}>Overwrite</button>
		</div>
	</div>
{/if}

<div bind:this={root}>
	{#if mode === 'markdown'}
		<!-- The raw document. `value` + `oninput` rather than `bind:value` so the
		     dirty tracking runs on exactly the same event that changes the text. -->
		<textarea
			class="mdsource"
			value={sourceText}
			readonly={!editable}
			{placeholder}
			aria-label="Document source (markdown)"
			spellcheck="false"
			oninput={(event) => {
				sourceText = event.currentTarget.value;
				noteChange(sourceText);
			}}></textarea>
	{:else}
		<div bind:this={mount}></div>
	{/if}
</div>

<Dialog bind:open={compareOpen} title="Compare your version with v{save.conflictVersion}" wide>
	<div class="compare">
		<div>
			<div class="sectlabel">Yours · based on v{save.version}</div>
			<Prose content={pending ?? doc.content} compact />
		</div>
		<div>
			<div class="sectlabel">Saved · v{save.conflictVersion}</div>
			<Prose content={theirContent ?? ''} compact />
		</div>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={askToDiscard}>Discard mine</button>
		<button class="btn btn--sm btn--danger" onclick={askToOverwrite}>Overwrite with mine</button>
	{/snippet}
</Dialog>

<ConfirmDialog
	bind:open={confirmingOverwrite}
	title="Overwrite"
	confirmLabel="Overwrite with mine"
	onconfirm={overwrite}
>
	Your version replaces what {conflictAuthor ?? 'someone else'} saved. This can't be undone.
</ConfirmDialog>

<ConfirmDialog
	bind:open={confirmingDiscard}
	title="Discard your changes"
	confirmLabel="Discard mine"
	onconfirm={discard}
>
	What you wrote since the last save is lost, and the page shows what
	{conflictAuthor ?? 'someone else'} saved. This can't be undone.
</ConfirmDialog>

<style>
	.compare {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-5);
		max-height: 60vh;
		overflow-y: auto;
		/* This pane is the scroller, so containment belongs here rather than on
		   the sheet around it. Without it a wheel gesture that reaches the
		   bottom keeps going into whatever is behind the dialog. */
		overscroll-behavior: contain;
	}
	/* Grid items are `min-width: auto` by default, so a table or a code block
	   inside one shoves the whole track wider than the dialog instead of
	   scrolling within it, which is how a conflict on a document with a table
	   in it became unreadable. `min-width: 0` lets the column take the width it
	   was given; the pane scrolls its own overflow. */
	.compare > div {
		min-width: 0;
		overflow-x: auto;
	}
	@media (max-width: 720px) {
		.compare {
			grid-template-columns: 1fr;
		}
	}
</style>
