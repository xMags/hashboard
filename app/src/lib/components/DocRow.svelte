<script lang="ts">
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import TaskMeter from '$lib/components/TaskMeter.svelte';
	import { isoInstant } from '$lib/format';
	import type { TaskProgress } from '$lib/markdown/task-progress';
	import { routes } from '$lib/routes';
	import type { BoardView, Visibility } from '$lib/types';

	type ListedDoc = {
		id: string;
		title: string;
		visibility: Visibility | null;
		progress: TaskProgress | null;
		updatedAt: string;
	};

	/** `board` is absent for a document that is on no board you can see. */
	let { doc, board, when }: { doc: ListedDoc; board?: BoardView; when: string } = $props();
</script>

<a class="row docrow" href={routes.doc(doc.id)}>
	{#if board}
		<span class="mark" title={board.name}><BoardMark {board} /></span>
		<span class="sr-only">{board.name}</span>
	{:else}
		<span class="mark mark--none"><Icon name="doc" /></span>
	{/if}

	<span class="title">{doc.title}</span>

	{#if doc.visibility === 'public'}
		<span class="shared" title="Public"><Icon name="globe" label="Public" /></span>
	{:else if doc.visibility === 'link-read' || doc.visibility === 'link-write'}
		<span class="shared" title="Shared by link"><Icon name="link" label="Shared by link" /></span>
	{/if}
	{#if doc.progress}<TaskMeter progress={doc.progress} />{/if}

	<time datetime={isoInstant(doc.updatedAt)}>{when}</time>
</a>

<style>
	.docrow {
		flex-wrap: nowrap;
		min-height: 40px;
		padding-block: 6px;
	}

	.mark {
		display: grid;
		flex: 0 0 auto;
	}
	.mark--none {
		place-items: center;
		width: 20px;
		height: 20px;
		border-radius: 5px;
		background: var(--surface-2);
		color: var(--ink-3);
	}
	.mark--none :global(svg),
	.shared :global(svg) {
		width: 13px;
		height: 13px;
	}

	.title {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
		font-weight: 450;
		color: var(--ink);
	}

	.shared {
		display: grid;
		flex: 0 0 auto;
		color: var(--ink-3);
	}

	time {
		flex: 0 0 auto;
		min-width: 62px;
		text-align: right;
		font-size: var(--text-xs);
		color: var(--ink-3);
		white-space: nowrap;
	}

	@media (max-width: 560px) {
		.docrow {
			min-height: 48px;
		}
		.title {
			display: -webkit-box;
			-webkit-box-orient: vertical;
			-webkit-line-clamp: 2;
			line-clamp: 2;
			white-space: normal;
		}
		time {
			min-width: 44px;
		}
	}
</style>
