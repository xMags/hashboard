<script lang="ts">
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import { compactAge, isoInstant } from '$lib/format';
	import { routes } from '$lib/routes';
	import type { BoardView, ProjectSummary } from '$lib/types';

	/**
	 * One project on Home: how far its checklists are, what comes next, and how
	 * many cards are in progress. The tile opens the board; each checklist in it
	 * opens that checklist.
	 */
	let {
		board,
		project
	}: { board: Pick<BoardView, 'id' | 'name' | 'icon' | 'color'>; project: ProjectSummary } =
		$props();

	const counted = (count: number, noun: string) => `${count} ${noun}${count === 1 ? '' : 's'}`;

	const hasStages = $derived(project.doing + project.todo > 0);
	const facts = $derived(
		[
			project.doing ? `${project.doing} doing` : '',
			project.todo ? `${project.todo} to do` : '',
			project.cardCount && !hasStages ? counted(project.cardCount, 'card') : '',
			project.docCount ? counted(project.docCount, 'document') : ''
		].filter(Boolean)
	);
</script>

<article class="tile">
	<header>
		<BoardMark {board} />
		<h2><a class="open" href={routes.board(board.id)}>{board.name}</a></h2>
		<time datetime={isoInstant(project.changedAt)}>{compactAge(project.changedAt)}</time>
	</header>

	{#each project.checklists as checklist (checklist.id)}
		{@const { done, total } = checklist.progress}
		<a class="checklist" href={routes.doc(checklist.id)}>
			<span class="line">
				<span class="name">{checklist.title}</span>
				<span class="figure">{done} of {total}</span>
			</span>
			<span class="track" aria-hidden="true">
				<span class="fill" style:width="{(done / total) * 100}%"></span>
			</span>
			{#if checklist.next}<span class="next">Next: {checklist.next}</span>{/if}
		</a>
	{/each}

	{#if project.latest.length}
		<ul>
			{#each project.latest as item (item.id)}
				<li>
					<a class="latest" href={item.type === 'doc' ? routes.doc(item.id) : routes.card(item.id)}>
						<Icon name={item.type === 'doc' ? 'doc' : 'board'} />
						<span class="name">{item.title}</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}

	<footer>
		{#each facts as fact (fact)}<span>{fact}</span>{:else}Nothing here yet{/each}
	</footer>
</article>

<style>
	.tile {
		position: relative;
		display: flex;
		flex-direction: column;
		gap: 14px;
		min-width: 0;
		padding: var(--space-4) 18px 14px;
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-lg);
		background: var(--surface);
		box-shadow: var(--elevation);
	}
	.tile:has(.open:hover) {
		border-color: var(--line-control);
	}

	header {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	header :global(.boardmark) {
		width: 26px;
		height: 26px;
		border-radius: 7px;
		font-size: 14px;
	}
	header :global(.boardmark svg) {
		width: 16px;
		height: 16px;
	}
	h2 {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font: 600 var(--text-md) / 1.3 var(--font-ui);
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	time,
	.figure {
		flex: 0 0 auto;
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--ink-3);
	}

	a {
		color: inherit;
		text-decoration: none;
	}
	/* The board's link covers the tile; the links inside sit above it. */
	.open::after {
		content: '';
		position: absolute;
		inset: 0;
		border-radius: inherit;
	}
	.checklist,
	.latest {
		position: relative;
		z-index: 1;
	}
	.checklist:hover .name,
	.latest:hover .name {
		color: var(--accent);
	}

	.checklist {
		display: flex;
		flex-direction: column;
		gap: 7px;
	}
	.line {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--space-3);
	}
	.name,
	.next {
		min-width: 0;
		overflow: hidden;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	.name {
		font-size: var(--text-base);
		color: var(--ink);
	}
	.next {
		font-size: var(--text-sm);
		color: var(--ink-2);
	}
	.track {
		height: 5px;
		overflow: hidden;
		border-radius: var(--radius-full);
		background: var(--line);
	}
	.fill {
		display: block;
		height: 100%;
		border-radius: inherit;
		background: var(--accent-fill);
	}

	ul {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
		padding: 0;
		list-style: none;
	}
	.latest {
		display: flex;
		align-items: center;
		gap: var(--space-2);
	}
	.latest .name {
		color: var(--ink-2);
	}
	.latest :global(svg) {
		flex: 0 0 auto;
		width: 14px;
		height: 14px;
		color: var(--ink-3);
	}

	footer {
		margin-top: auto;
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	footer span + span::before {
		content: '·';
		margin-inline: 7px;
	}

	/* Room for a fingertip on each line. */
	@media (max-width: 720px) {
		.latest {
			min-height: 36px;
		}
		ul {
			gap: 0;
		}
	}
</style>
