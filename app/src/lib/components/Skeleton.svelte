<script lang="ts" module>
	export type SkeletonKind = 'board' | 'doc' | 'card' | 'list' | 'sheet';
	/** The `.page` width of a list page: its modifier class, or none. */
	export type PageWidth = 'settings' | 'list' | 'fill' | 'default';
</script>

<script lang="ts">
	/**
	 * The shape of a page that is still loading.
	 *
	 * Each kind reuses the real page's layout classes (`.boardbar`, `.col`,
	 * `.docwrap`, `.page`, `.rows`), so the placeholders sit where the content
	 * will land and nothing shifts when it arrives. Widths come from a fixed
	 * table rather than `Math.random`, so a skeleton never reshuffles between
	 * renders and the server and the client draw the same one.
	 */
	let { kind, width = 'settings' }: { kind: SkeletonKind; width?: PageWidth } = $props();

	const WIDTHS = [92, 64, 78, 55, 86, 70, 48, 81, 60, 74];
	const w = (n: number) => `${WIDTHS[n % WIDTHS.length]}%`;
	/** Cards per column: uneven, like a real board. */
	const COLUMN_CARDS = [3, 5, 2];
</script>

{#snippet lines(count: number, offset = 0)}
	{#each { length: count }, n (n)}
		<span class="sk sk--line" style:width={w(n + offset)}></span>
	{/each}
{/snippet}

{#snippet cardTiles(count: number, offset: number)}
	{#each { length: count }, n (n)}
		<div class="sktile">
			<span class="sk sk--line" style:width={w(n + offset)}></span>
		</div>
	{/each}
{/snippet}

<div class="sr-only" role="status">Loading</div>

{#if kind === 'board'}
	<div class="boardbar" aria-hidden="true">
		<div class="boardbar-title">
			<span class="sk sk--title" style:width="220px"></span>
			<span class="sk sk--line skdesc" style:width="320px" style:margin-top="8px"></span>
		</div>
		<span class="sk sk--btn"></span>
		<span class="sk sk--btn"></span>
		<span class="sk sk--btn sk--btn-wide"></span>
	</div>
	<div class="sktabs" aria-hidden="true"><span class="sk sk--line" style:width="60%"></span></div>
	<div class="board" aria-hidden="true">
		<div class="lanes">
			{#each COLUMN_CARDS as count, c (c)}
				<section class="col skcol" class:skcol--off={c > 0}>
					<div class="col-hd"><span class="sk sk--line" style:width="38%"></span></div>
					<div class="skcards">{@render cardTiles(count, c * 3)}</div>
				</section>
			{/each}
		</div>
	</div>
{:else if kind === 'doc'}
	<div class="skdocbar" aria-hidden="true">
		<span class="sk sk--line" style:width="180px"></span>
		<span class="sk sk--btn" style:margin-left="auto"></span>
		<span class="sk sk--btn"></span>
	</div>
	<div class="docwrap" aria-hidden="true">
		<div class="skprose">
			<span class="sk sk--doctitle"></span>
			<div class="skpara">{@render lines(4)}</div>
			<span class="sk sk--heading"></span>
			<div class="skpara">{@render lines(5, 4)}</div>
			<div class="skpara">{@render lines(3, 2)}</div>
		</div>
		<div class="skoutline">{@render lines(5, 3)}</div>
	</div>
{:else if kind === 'card'}
	<div class="skcard" aria-hidden="true">
		<div class="skprose">
			<span class="sk sk--line" style:width="160px"></span>
			<span class="sk sk--cardtitle"></span>
			<div class="skpara">{@render lines(4)}</div>
			<div class="skpara">{@render lines(3, 5)}</div>
		</div>
		<div class="skside">{@render lines(6, 1)}</div>
	</div>
{:else if kind === 'sheet'}
	<!-- The inside of the card overlay; the sheet around it is the real one. -->
	<div class="sheet-hd" aria-hidden="true">
		<div class="skprose" style:flex="1">
			<span class="sk sk--line" style:width="140px"></span>
			<span class="sk sk--title" style:width="60%"></span>
		</div>
	</div>
	<div class="sheet-body" aria-hidden="true">
		<span class="sheet-side sk sk--strip"></span>
		<div class="skprose">
			<div class="skpara">{@render lines(4)}</div>
			<div class="skpara">{@render lines(3, 5)}</div>
		</div>
	</div>
{:else}
	<div
		class="page"
		class:page--settings={width === 'settings'}
		class:page--list={width === 'list'}
		class:page--fill={width === 'fill'}
		aria-hidden="true"
	>
		<div class="page-hd"><span class="sk sk--title" style:width="180px"></span></div>
		<div class="panel">
			<div class="rows">
				{#each { length: 7 }, n (n)}
					<div class="row">
						<span class="sk sk--dot"></span>
						<span class="sk sk--line" style:width={`calc(${w(n)} * 0.5)`}></span>
						<span class="sk sk--line sk--meta"></span>
					</div>
				{/each}
			</div>
		</div>
	</div>
{/if}

<style>
	/* One placeholder bar. A soft band of light sweeps across it; the band is
	   a pseudo-element moved by `transform`, so the sweep is composited and
	   never repaints the page. The delay keeps every bar's band in step, as
	   if one light passed over the whole page. */
	.sk {
		display: block;
		position: relative;
		overflow: hidden;
		border-radius: var(--radius-xs);
		/* A tint of the ink rather than a surface token: the surfaces are
		   one step apart on purpose, too close for a placeholder to read on
		   white, and the tint stays the same strength in both themes. */
		background: color-mix(in srgb, var(--ink) 7%, transparent);
	}
	.sk::after {
		content: '';
		position: absolute;
		inset: 0;
		transform: translateX(-100%);
		background: linear-gradient(
			90deg,
			transparent,
			color-mix(in srgb, var(--ink) 6%, transparent),
			transparent
		);
		animation: sk-sweep 1.4s var(--ease) infinite;
	}
	@keyframes sk-sweep {
		to {
			transform: translateX(100%);
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.sk::after {
			animation: none;
			display: none;
		}
	}

	.sk--line {
		height: 10px;
		max-width: 100%;
	}
	.sk--title {
		height: 20px;
		max-width: 100%;
	}
	.sk--doctitle {
		height: 32px;
		width: 55%;
		margin-bottom: var(--space-6);
	}
	.sk--cardtitle {
		height: 26px;
		width: 62%;
		margin: var(--space-3) 0 var(--space-6);
	}
	.sk--heading {
		height: 16px;
		width: 30%;
		margin: var(--space-8) 0 var(--space-4);
	}
	/* The phone board's row of column tabs. */
	.sktabs {
		display: none;
	}
	.sk--btn {
		width: var(--control-h);
		height: var(--control-h);
		border-radius: var(--radius-sm);
	}
	.sk--btn-wide {
		width: 96px;
	}
	.sk--dot {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
	}
	.sk--meta {
		width: 64px;
		margin-left: auto;
	}

	/* Board: the real `.col` gives the lane; tiles match `.card`'s box. */
	.skcards {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.sktile {
		display: flex;
		align-items: center;
		min-height: 38px;
		padding: 0 var(--space-3);
		background: var(--surface);
		border: 1px solid var(--line-strong);
		border-radius: var(--radius-md);
	}
	@media (max-width: 720px) {
		.skdesc {
			display: none;
		}
		.boardbar .sk--btn {
			flex: 0 0 36px;
			height: 36px;
		}
		.boardbar .sk--btn-wide {
			display: none;
		}
		.sktabs {
			display: flex;
			align-items: center;
			height: 48px;
			padding: 0 var(--space-4) var(--space-3);
		}
		.skcol .col-hd {
			display: none;
		}
		.sktile {
			min-height: 44px;
		}
		.skcol--off {
			display: none;
		}
		.skcol {
			width: auto;
			flex: 1 1 auto;
		}
	}

	/* Document: the bar mirrors `.docbar`'s height, the body the real grid. */
	.skdocbar {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		min-height: 52px;
		padding: var(--space-2) var(--space-6);
		border-bottom: 1px solid var(--line);
	}
	.skprose {
		display: flex;
		flex-direction: column;
		min-width: 0;
		max-width: 72ch;
	}
	.skpara {
		display: flex;
		flex-direction: column;
		gap: 12px;
		margin-bottom: var(--space-6);
	}
	.skoutline,
	.skside {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	@media (max-width: 1100px) {
		.skoutline {
			display: none;
		}
	}

	/* Card page: the same grid as `.cardwrap` on the card route. */
	.skcard {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 300px;
		gap: var(--space-10);
		max-width: 1180px;
		margin: 0 auto;
		padding: var(--space-6) var(--space-8) var(--space-16);
	}
	.skcard .skprose {
		gap: 0;
		max-width: 760px;
	}
	.skcard .skprose > .sk--line:first-child {
		margin-bottom: var(--space-3);
	}
	.sheet-hd .skprose {
		gap: var(--space-3);
	}
	.sheet-body .skprose {
		max-width: none;
	}
	/* The details strip, at the height of its one-line form. */
	.sk--strip {
		height: 62px;
		border-radius: var(--radius-lg);
	}
	@media (max-width: 900px) {
		.skcard {
			grid-template-columns: minmax(0, 1fr);
			padding: var(--space-5) var(--space-5) var(--space-12);
		}
		.skcard .skside {
			display: none;
		}
	}

	.page .row {
		pointer-events: none;
	}
</style>
