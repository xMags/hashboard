<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import type { Snippet } from 'svelte';

	/** A token or code that is shown once, with a button to copy it. */
	let {
		title,
		value,
		onclose,
		children
	}: {
		title: string;
		value: string;
		onclose: () => void;
		children: Snippet;
	} = $props();

	const COPIED_MS = 1500;
	let copied = $state(false);

	async function copy() {
		try {
			await navigator.clipboard.writeText(value);
		} catch {
			return; // Not allowed to copy; the value is on screen to select by hand.
		}
		copied = true;
		setTimeout(() => (copied = false), COPIED_MS);
	}
</script>

<div class="secret">
	<header>
		<strong>{title}</strong>
		<span class="sp"></span>
		<button class="btn btn--sm" onclick={copy}>
			<Icon name={copied ? 'check' : 'copy'} />
			{copied ? 'Copied' : 'Copy'}
		</button>
		<button class="btn btn--sm btn--ghost" onclick={onclose}>
			<Icon name="x" label="Dismiss" />
		</button>
	</header>
	<code>{value}</code>
	<p>{@render children()}</p>
</div>

<style>
	.secret {
		margin: var(--space-3) var(--space-4);
		padding: var(--space-3);
		border: 1px solid var(--accent);
		border-radius: var(--radius-md);
	}
	header {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	strong {
		font-weight: 600;
	}
	code {
		display: block;
		margin-block: var(--space-2);
		font: 400 var(--text-sm) / 1.5 var(--font-mono);
		word-break: break-all;
		user-select: all;
	}
	p {
		font-size: var(--text-sm);
		color: var(--ink-2);
		text-wrap: pretty;
	}
</style>
