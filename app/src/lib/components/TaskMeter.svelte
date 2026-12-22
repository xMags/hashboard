<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import type { TaskProgress } from '$lib/markdown/task-progress';

	/** How far a checklist is, at the end of a list row. */
	let { progress }: { progress: TaskProgress } = $props();

	const isDone = $derived(progress.done === progress.total);
	const percent = $derived((progress.done / progress.total) * 100);
</script>

{#if isDone}
	<span class="meter meter--done"><Icon name="check" /> Done</span>
{:else}
	<span class="meter">
		{progress.done} of {progress.total}
		<span class="track" aria-hidden="true"><span class="fill" style:width="{percent}%"></span></span
		>
	</span>
{/if}

<style>
	.meter {
		display: inline-flex;
		flex: 0 0 auto;
		align-items: center;
		gap: var(--space-2);
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--ink-2);
		white-space: nowrap;
	}

	.meter--done {
		gap: var(--space-1);
		color: var(--ink-3);
	}
	.meter--done :global(svg) {
		width: 13px;
		height: 13px;
		color: var(--ok);
	}

	.track {
		width: 64px;
		height: 4px;
		overflow: hidden;
		border-radius: var(--radius-full);
		background: var(--surface-2);
	}
	/* The row turns this same grey on hover, which would hide the track. */
	:global(a.row:hover) .track {
		background: var(--line-strong);
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent-fill);
	}

	/* On a phone the title needs the room more than the bar does. */
	@media (max-width: 560px) {
		.track {
			display: none;
		}
	}
</style>
