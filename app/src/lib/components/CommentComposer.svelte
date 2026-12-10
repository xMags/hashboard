<script lang="ts">
	import Principal from '$lib/components/Principal.svelte';
	import type { PrincipalView } from '$lib/types';

	/**
	 * The box for writing a comment. Enter inserts a newline (a comment body is
	 * markdown and multi-line comments are normal); Ctrl/Cmd+Enter sends.
	 */
	let {
		me,
		onsubmit
	}: {
		me: PrincipalView;
		onsubmit: (body: string) => Promise<void>;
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
		if (event.key === 'Enter' && (event.metaKey || event.ctrlKey)) {
			event.preventDefault();
			send();
		}
	}
</script>

<div class="composer">
	<Principal principal={me} large me />
	<div class="box">
		<textarea
			bind:value={draft}
			onkeydown={onKeyDown}
			placeholder="Write a comment"
			rows="2"
			aria-label="Write a comment"></textarea>
		<div class="ft">
			<span class="hint">Markdown works · Ctrl+Enter to send</span>
			<button class="btn btn--sm btn--primary" disabled={!canSend} onclick={send}>Comment</button>
		</div>
	</div>
</div>

<style>
	.box {
		flex: 1;
		min-width: 0;
		padding: 0;
		border: 1px solid var(--line-control);
		border-radius: var(--radius-md);
		background: var(--ground);
		transition: border-color var(--motion-ui) var(--ease);
	}
	.box:focus-within {
		border-color: var(--accent);
		box-shadow: 0 0 0 1px var(--accent);
	}
	textarea {
		display: block;
		width: 100%;
		min-height: 56px;
		field-sizing: content;
		max-height: 320px;
		border: none;
		resize: none;
		background: transparent;
		color: var(--ink);
		font: 400 var(--text-base) / 1.55 var(--font-ui);
		padding: 10px var(--space-3) 4px;
		outline: none;
	}
	textarea::placeholder {
		color: var(--ink-3);
	}
	.ft {
		display: flex;
		align-items: center;
		justify-content: flex-end;
		gap: var(--space-3);
		padding: 4px 6px 6px var(--space-3);
	}
	@media (hover: none) {
		.hint {
			visibility: hidden;
		}
	}
	.hint {
		margin-right: auto;
		font-size: var(--text-xs);
		color: var(--ink-3);
	}
</style>
