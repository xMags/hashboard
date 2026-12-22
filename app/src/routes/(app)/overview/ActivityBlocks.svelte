<script lang="ts">
	import BoardMark from '$lib/components/BoardMark.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import {
		clockTime,
		DAY_PERIODS,
		dayPeriod,
		eventTime,
		isoInstant,
		type DayPeriod
	} from '$lib/format';
	import { routes } from '$lib/routes';
	import type { ActivityBlock, BoardView, PrincipalView } from '$lib/types';
	import { onMount } from 'svelte';

	/** Recent work by day, then by project: what changed, not every save. */
	let {
		blocks,
		boards,
		principals
	}: {
		blocks: ActivityBlock[];
		boards: ReadonlyMap<string, BoardView>;
		principals: Record<string, PrincipalView>;
	} = $props();

	const LINES_SHOWN = 3;

	let expanded = $state<Record<string, boolean>>({});

	// The server can only guess where the viewer's midnight is, so the page
	// first repeats its answer and then switches to the viewer's own clock.
	let usesViewerClock = $state(false);
	onMount(() => {
		usesViewerClock = true;
	});

	const days = $derived(
		DAY_PERIODS.map((period) => ({
			period,
			blocks: blocks.filter((block) => periodOf(block) === period)
		})).filter((day) => day.blocks.length > 0)
	);

	function periodOf(block: ActivityBlock): DayPeriod {
		return usesViewerClock ? dayPeriod(block.lastAt) : block.period;
	}

	/** Under "Yesterday" the useful part is the time, not the date again. */
	function blockTime(block: ActivityBlock, period: DayPeriod): string {
		return period === 'Yesterday' ? clockTime(block.lastAt) : eventTime(block.lastAt);
	}

	/** Hiding a single line would take the same room as showing it. */
	function shownLines({ id, lines }: ActivityBlock) {
		const fits = lines.length <= LINES_SHOWN + 1;
		return fits || expanded[id] ? lines : lines.slice(0, LINES_SHOWN);
	}
</script>

{#each days as { period, blocks: dayBlocks } (period)}
	<h3>{period}</h3>
	{#each dayBlocks as block (block.id)}
		{@const board = block.boardId ? boards.get(block.boardId) : undefined}
		{@const actor = principals[block.actorId]}
		{@const lines = shownLines(block)}
		<section class="block">
			<header>
				{#if board}
					<BoardMark {board} />
					<a class="nm" href={routes.board(board.id)}>{board.name}</a>
				{:else}
					<span class="loose"><Icon name="doc" /></span>
					<span class="nm">Not on a board</span>
				{/if}
				{#if actor}<Principal principal={actor} />{/if}
				<time datetime={isoInstant(block.lastAt)}>{blockTime(block, period)}</time>
			</header>

			<ul>
				{#each lines as line (line.id)}
					<li>
						{#if line.href}
							<a class="what" href={line.href} title={line.text}>{line.text}</a>
						{:else}
							<span class="what" title={line.text}>{line.text}</span>
						{/if}
						{#if line.note}<span class="note" class:note--new={line.isNew}>{line.note}</span>{/if}
					</li>
				{/each}
			</ul>
			{#if lines.length < block.lines.length}
				<button class="more" onclick={() => (expanded[block.id] = true)}>
					{block.lines.length - lines.length} more
				</button>
			{/if}
		</section>
	{/each}
{/each}

<style>
	h3 {
		margin-top: var(--space-4);
		font: 600 var(--text-xs) / 1 var(--font-ui);
		color: var(--ink-3);
	}
	.block {
		--name-start: 30px;
		padding-block: var(--space-3);
	}
	.block + .block {
		border-top: 1px solid var(--line);
	}

	header {
		display: flex;
		align-items: center;
		gap: 10px;
	}
	header .nm {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		font: 600 var(--text-base) / var(--leading-ui) var(--font-ui);
		color: var(--ink);
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	header :global(.pr) {
		width: 18px;
		height: 18px;
		font-size: 9px;
	}
	.loose {
		display: grid;
		place-items: center;
		width: 20px;
		height: 20px;
		color: var(--ink-3);
	}
	.loose :global(svg) {
		width: 15px;
		height: 15px;
	}
	time {
		font-size: var(--text-xs);
		font-variant-numeric: tabular-nums;
		color: var(--ink-3);
		white-space: nowrap;
	}

	ul {
		margin: 2px 0 0;
		padding: 0 0 0 var(--name-start);
		list-style: none;
	}
	li {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		padding-top: 4px;
		font-size: var(--text-sm);
		line-height: 1.45;
	}
	.what {
		flex: 1;
		min-width: 0;
		overflow: hidden;
		color: var(--ink-2);
		text-decoration: none;
		text-overflow: ellipsis;
		white-space: nowrap;
	}
	a:hover {
		color: var(--accent);
	}
	.note {
		font-size: var(--text-xs);
		color: var(--ink-3);
		white-space: nowrap;
	}
	.note--new {
		font-weight: 500;
		color: var(--accent);
	}
	.more {
		margin-left: var(--name-start);
		padding: 4px 0 0;
		border: none;
		background: none;
		font: 400 var(--text-xs) / 1.45 var(--font-ui);
		color: var(--ink-3);
		cursor: pointer;
	}
	.more:hover {
		color: var(--accent);
	}

	@media (hover: none) {
		li,
		.more {
			min-height: 36px;
			align-items: center;
		}
	}
</style>
