<script lang="ts">
	import Principal from '$lib/components/Principal.svelte';
	import Prose from '$lib/components/Prose.svelte';
	import { compactAge, isoInstant } from '$lib/format';
	import type { CommentView, PrincipalView } from '$lib/types';

	/**
	 * Comments on a card or a document.
	 *
	 * Bodies render as markdown at `--text-base` with `--leading-prose`: a
	 * comment is something you read, not chrome, but it is not a document
	 * either — so it steps up in leading without stepping up in size.
	 *
	 * An agent's comment is rendered by the same rule as a human's, with the
	 * `agent` kind tag beside the name. That tag is the entire difference.
	 */
	let {
		comments,
		principals,
		me,
		canWrite = true,
		onsubmit,
		ondelete
	}: {
		comments: CommentView[];
		principals: Record<string, PrincipalView>;
		/** Null for an anonymous share-link visitor — no composer, no delete. */
		me: PrincipalView | null;
		/** Commenting is a write on the subject; readers see the thread only. */
		canWrite?: boolean;
		onsubmit: (body: string) => Promise<void>;
		ondelete?: (id: string) => Promise<void>;
	} = $props();

	let draft = $state('');
	let sending = $state(false);

	const canSend = $derived(draft.trim().length > 0 && !sending);

	async function send() {
		if (!canSend) return;
		sending = true;
		try {
			await onsubmit(draft.trim());
			draft = '';
		} finally {
			sending = false;
		}
	}

	function onKeyDown(event: KeyboardEvent) {
		// Enter inserts a newline — a comment body is markdown and multi-line
		// comments are normal. Cmd/Ctrl+Enter sends, matching every other
		// developer tool.
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			send();
		}
	}
</script>

{#each comments as comment (comment.id)}
	{@const author = principals[comment.authorId]}
	<div class="cmt">
		{#if author}<Principal principal={author} large me={author.id === me?.id} />{/if}
		<div style="min-width:0;flex:1">
			<div class="who">
				<span class="nm">{author?.displayName ?? 'unknown'}</span>
				{#if author?.kind === 'agent'}<span class="kind">agent</span>{/if}
				<time class="when" datetime={isoInstant(comment.createdAt)}>
					{compactAge(comment.createdAt)}
				</time>
				{#if ondelete && me !== null && author?.id === me.id}
					<span class="sp"></span>
					<button class="btn btn--sm btn--ghost" onclick={() => ondelete?.(comment.id)}>
						Delete
					</button>
				{/if}
			</div>
			<div class="body"><Prose content={comment.body} compact /></div>
		</div>
	</div>
{/each}

{#if me !== null && canWrite}
	<div class="composer">
		<Principal principal={me} large me />
		<div style="flex:1">
			<textarea
				class="input"
				bind:value={draft}
				onkeydown={onKeyDown}
				placeholder="Write a comment…"
				rows="2"
				aria-label="Write a comment"></textarea>
			<div class="row-h" style="justify-content:flex-end;margin-top:var(--space-2)">
				<span style="font-size:var(--text-xs);color:var(--ink-3)">Markdown · ⌘↵ to send</span>
				<button class="btn btn--sm btn--primary" disabled={!canSend} onclick={send}>Comment</button>
			</div>
		</div>
	</div>
{/if}

<style>
	/* `.composer .box` in app.css styles the mockup's static placeholder; the
	   real composer is a textarea, so it takes the same footprint via .input. */
	.composer textarea {
		display: block;
	}
	.who .sp {
		flex: 1;
	}
</style>
