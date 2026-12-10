<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { routes } from '$lib/routes';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const enter = $derived(data.signedIn ? routes.overview() : routes.login());
	const enterLabel = $derived(data.signedIn ? 'Open hashboard' : 'Sign in');

	const repoUrl = 'https://github.com/xMags/hashboard';

	// The board in the hero. Static copy: the landing page is public and must
	// never show anything from inside the instance.
	type Tile = { title: string; label: [string, number]; who?: 'agent' | 'human'; due?: string };
	const lanes: { name: string; tiles: Tile[] }[] = [
		{
			name: 'Backlog',
			tiles: [
				{ title: 'Export a board as markdown', label: ['backend', 2] },
				{ title: 'Keyboard shortcuts for cards', label: ['design', 3], who: 'human' }
			]
		},
		{
			name: 'In progress',
			tiles: [
				{ title: 'Realtime board sync', label: ['backend', 2], who: 'agent', due: 'Dec 18' },
				{ title: 'Redesign the card page', label: ['design', 3], who: 'human' }
			]
		},
		{
			name: 'Done',
			tiles: [
				{ title: 'Self-hosted fonts', label: ['quick win', 1] },
				{ title: 'Single sign-on', label: ['backend', 2], who: 'agent' }
			]
		}
	];
</script>

<svelte:head>
	<title>hashboard · Boards and documents, for people and agents</title>
	<meta
		name="description"
		content="A fast, self-hosted board app where every card is a full markdown document and AI agents work alongside people."
	/>
</svelte:head>

<!-- A showpiece like sign-in: always dark, whatever the theme. -->
<div class="lp" data-theme="dark">
	<header class="lp-bar">
		<a class="lp-brand" href={routes.landing()}>
			{@render mark('lp-grad-bar')}
			hashboard
		</a>
		<nav>
			<a href="/api/docs" rel="external">API reference</a>
			<a class="lp-src" href={repoUrl}><Icon name="github" /> Source</a>
			<a class="lp-go lp-go--sm" href={enter}>{enterLabel}</a>
		</nav>
	</header>

	<main>
		<section class="lp-hero">
			<p class="lp-cap">Self-hosted · Open source</p>
			<h1>Boards and documents, for people and agents.</h1>
			<p class="lp-lede">
				A board app that opens instantly. Every card is a full markdown document, and AI agents work
				on it beside you, under their own names.
			</p>
			<div class="lp-cta">
				<a class="lp-go" href={enter}>{enterLabel} {@render arrow()}</a>
				<a class="lp-quiet" href="#agents">How agents use it</a>
			</div>
		</section>

		<!-- The product, drawn in its own visual language. Decorative: the copy
		     above and below says what it shows. -->
		<div class="lp-shot" aria-hidden="true">
			<div class="lp-window">
				<div class="lp-window-hd">
					<span class="dots"><i></i><i></i><i></i></span>
					<b>Hashboard roadmap</b>
					<span class="sp"></span>
					<span class="pill">Private · Share</span>
					<span class="pill pill--fill">New card</span>
				</div>
				<div class="lp-lanes">
					{#each lanes as lane (lane.name)}
						<div class="lp-lane">
							<div class="lp-lane-hd">{lane.name} <span>{lane.tiles.length}</span></div>
							{#each lane.tiles as tile (tile.title)}
								<div class="lp-tile">
									<span class="t">{tile.title}</span>
									<span class="m">
										<span class="chip"><i class="c{tile.label[1]}"></i>{tile.label[0]}</span>
										{#if tile.due}<span class="due">{tile.due}</span>{/if}
										{#if tile.who === 'agent'}<span class="av av--agent">CL</span>{/if}
										{#if tile.who === 'human'}<span class="av">AD</span>{/if}
									</span>
								</div>
							{/each}
						</div>
					{/each}
				</div>
				<!-- One card keeps moving on, as work does. -->
				<div class="lp-tile lp-tile--moving">
					<span class="t">Rate-limit uploads</span>
					<span class="m"
						><span class="chip"><i class="c4"></i>infra</span><span class="av av--agent">CL</span
						></span
					>
				</div>
			</div>
		</div>

		<section class="lp-points" aria-label="What it does">
			<div>
				<h2>Opens instantly</h2>
				<p>
					Pages load in an instant and stay light. No add-ons and no clutter between you and your
					work.
				</p>
			</div>
			<div>
				<h2>Cards are documents</h2>
				<p>
					Headings, tables, task lists and code, with a full history. Notes and specs that aren't
					tasks live alongside the boards.
				</p>
			</div>
			<div>
				<h2>Agents are teammates</h2>
				<p>
					Give an agent its own account, assign it cards, and see its edits and comments signed with
					its name.
				</p>
			</div>
		</section>

		<section class="lp-agents" id="agents">
			<div class="lp-agents-copy">
				<p class="lp-cap">For agents</p>
				<h2>Every page is also markdown.</h2>
				<p>
					Add <code>.md</code> to the address of any board, card or document and an agent reads it as
					plain markdown. It writes back through the same API people's pages use, and a stale edit is
					stopped rather than saved over someone's work.
				</p>
				<p>Connect an agent over MCP, or script it against the API.</p>
				<a class="lp-quiet" href="/api/docs" rel="external"
					>Read the API reference {@render arrow()}</a
				>
			</div>

			<div class="lp-term" aria-label="An example request and its markdown reply">
				<div class="lp-term-hd">Terminal</div>
				<pre><span class="p">$</span> <span class="c"
						>curl -H "Authorization: Bearer hb_…" \
    https://hb.example.com/cards/9f3a2b.md</span
					>

<span class="d">---</span>
<span class="k">title:</span> Realtime board sync
<span class="k">column:</span> In progress
<span class="k">assignees:</span> [Claude, Ada]
<span class="k">version:</span> 7
<span class="d">---</span>

<span class="h"># Realtime board sync</span>

Board state only. Documents stay version-checked.

- [x] Card moves appear within 200ms
- [ ] Choose SSE or WebSocket</pre>
			</div>
		</section>

		<section class="lp-closer">
			<h2>Your boards, on your own server.</h2>
			<p>One process and one database file. Back it up by copying it.</p>
			<div class="lp-cta">
				<a class="lp-go" href={enter}>{enterLabel} {@render arrow()}</a>
				<a class="lp-quiet" href={repoUrl}>Run your own</a>
			</div>
		</section>
	</main>

	<footer class="lp-foot">
		<span class="lp-brand lp-brand--sm">{@render mark('lp-grad-foot')} hashboard</span>
		<span class="sp"></span>
		<a href="/api/docs" rel="external">API reference</a>
		<a href="/llms.txt" rel="external">llms.txt</a>
		<a href={repoUrl}>Source</a>
	</footer>
</div>

{#snippet mark(id: string)}
	<svg class="lp-mark" viewBox="0 0 24 24" aria-hidden="true">
		<defs>
			<linearGradient {id} x1="0" y1="0" x2="1" y2="1">
				<stop offset="0" style="stop-color: var(--mark-1)" />
				<stop offset=".35" style="stop-color: var(--mark-2)" />
				<stop offset=".7" style="stop-color: var(--mark-3)" />
				<stop offset="1" style="stop-color: var(--mark-5)" />
			</linearGradient>
		</defs>
		<path d="M9 3 7 21M17 3l-2 18M4 8.5h16.5M3.5 15.5H20" stroke="url(#{id})" />
	</svg>
{/snippet}

{#snippet arrow()}
	<svg class="lp-arrow" viewBox="0 0 24 24" aria-hidden="true"
		><path d="M5 12h14M13 6l6 6-6 6" /></svg
	>
{/snippet}

<style>
	/* The sign-in page's palette, laid out as a page. Local on purpose: this
	   screen is always dark and outside the app's flat theme. */
	.lp {
		--g-ground: #070a1c;
		--g-panel: #0d1236;
		--g-tile: #1a2152;
		--g-ink: #f2f4ff;
		--g-ink-soft: #d5dbff;
		--g-label: #c3cbff;
		--g-muted: #a2abd4;
		--g-line: rgb(242 244 255 / 0.1);
		--g-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
		min-height: 100vh;
		color: var(--g-ink);
		background: radial-gradient(50% 40% at 50% 0%, #141c4c 0%, transparent 100%), var(--g-ground);
		overflow-x: hidden;
	}
	.sp {
		flex: 1;
	}

	/* ===== Bar ===== */
	.lp-bar {
		position: sticky;
		top: 0;
		z-index: 10;
		display: flex;
		align-items: center;
		gap: 16px;
		height: 60px;
		padding: 0 max(24px, calc((100% - 1072px) / 2));
		background: rgb(7 10 28 / 0.75);
		backdrop-filter: blur(14px);
		border-bottom: 1px solid var(--g-line);
	}
	.lp-bar nav {
		display: flex;
		align-items: center;
		gap: 22px;
		margin-left: auto;
	}
	.lp-bar nav a:not(.lp-go) {
		color: var(--g-muted);
		text-decoration: none;
		font-size: 13.5px;
		transition: color 0.15s ease;
	}
	.lp-bar nav a:not(.lp-go):hover {
		color: var(--g-ink);
	}
	.lp-src {
		display: inline-flex;
		align-items: center;
		gap: 7px;
	}
	.lp-src :global(svg) {
		width: 15px;
		height: 15px;
	}
	.lp-brand {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--g-ink);
		text-decoration: none;
		font: 700 16px/1 var(--font-ui);
		letter-spacing: -0.015em;
	}
	.lp-brand--sm {
		font-size: 14px;
	}
	.lp-mark {
		width: 20px;
		height: 20px;
		fill: none;
		stroke-width: 2.6;
		stroke-linecap: round;
	}

	/* ===== Buttons ===== */
	.lp-go {
		display: inline-flex;
		align-items: center;
		gap: 10px;
		height: 48px;
		padding: 0 20px;
		border-radius: 8px;
		background: var(--g-ink);
		color: var(--g-ground);
		font: 700 15px/1 var(--font-ui);
		text-decoration: none;
		transition:
			background 0.2s ease,
			transform 0.1s ease;
	}
	.lp-go:hover {
		background: #fff;
	}
	.lp-go:active {
		transform: translateY(1px);
	}
	.lp-go--sm {
		height: 34px;
		padding: 0 14px;
		font-size: 13.5px;
		font-weight: 600;
	}
	.lp-quiet {
		display: inline-flex;
		align-items: center;
		gap: 8px;
		color: var(--g-label);
		font-size: 14.5px;
		font-weight: 500;
		text-decoration: none;
		transition: color 0.15s ease;
	}
	.lp-quiet:hover {
		color: var(--g-ink);
	}
	.lp-arrow {
		width: 17px;
		height: 17px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform 0.2s ease;
	}
	.lp-go:hover .lp-arrow,
	.lp-quiet:hover .lp-arrow {
		transform: translateX(2px);
	}
	.lp :global(a:focus-visible) {
		outline: 2px solid var(--mark-1);
		outline-offset: 3px;
		border-radius: 6px;
	}

	.lp-cap {
		margin: 0;
		font: 500 11.5px/1.2 var(--font-mono);
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--g-label);
	}
	.lp-cta {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 14px 26px;
	}

	/* ===== Hero ===== */
	.lp-hero {
		max-width: 1120px;
		margin: 0 auto;
		padding: 96px 24px 56px;
		text-align: center;
		display: flex;
		flex-direction: column;
		align-items: center;
		animation: rise 0.7s var(--g-ease) both;
	}
	.lp-hero h1 {
		margin: 22px 0 0;
		max-width: 20ch;
		font: 800 clamp(40px, 6.4vw, 76px) / 1.02 var(--font-ui);
		letter-spacing: -0.04em;
		text-wrap: balance;
	}
	.lp-lede {
		margin: 22px 0 0;
		max-width: 56ch;
		font-size: 17px;
		line-height: 1.55;
		color: var(--g-ink-soft);
		text-wrap: balance;
	}
	.lp-hero .lp-cta {
		justify-content: center;
		margin-top: 34px;
	}

	/* ===== Product shot ===== */
	.lp-shot {
		position: relative;
		max-width: 1120px;
		margin: 0 auto;
		padding: 0 24px;
		animation: slide-up 1.1s var(--g-ease) 0.2s both;
	}
	.lp-shot::before {
		content: '';
		position: absolute;
		inset: 10% 10% -10%;
		background: radial-gradient(50% 50% at 50% 50%, rgb(66 99 235 / 0.3), transparent 70%);
		filter: blur(40px);
		z-index: 0;
	}
	.lp-window {
		position: relative;
		z-index: 1;
		border-radius: 14px;
		background: linear-gradient(160deg, rgb(255 255 255 / 0.06), transparent 35%), var(--g-panel);
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.08),
			inset 0 1px 0 rgb(255 255 255 / 0.1),
			0 50px 100px -30px rgb(0 0 0 / 0.8);
		padding: 0 0 22px;
		overflow: hidden;
	}
	.lp-window-hd {
		display: flex;
		align-items: center;
		gap: 12px;
		height: 56px;
		padding: 0 22px;
		border-bottom: 1px solid var(--g-line);
		font-size: 14px;
	}
	.lp-window-hd b {
		font-weight: 600;
	}
	.dots {
		display: flex;
		gap: 6px;
		margin-right: 6px;
	}
	.dots i {
		width: 10px;
		height: 10px;
		border-radius: 50%;
		background: rgb(242 244 255 / 0.14);
	}
	.pill {
		display: inline-flex;
		align-items: center;
		height: 30px;
		padding: 0 12px;
		border-radius: 6px;
		font-size: 12.5px;
		font-weight: 500;
		color: var(--g-ink-soft);
		box-shadow: inset 0 0 0 1px rgb(242 244 255 / 0.16);
	}
	.pill--fill {
		background: #4263eb;
		color: #fff;
		box-shadow: none;
		font-weight: 600;
	}
	.lp-lanes {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: 14px;
		padding: 20px 22px 0;
	}
	.lp-lane {
		border-radius: 10px;
		padding: 4px 8px 8px;
		background: rgb(255 255 255 / 0.03);
		display: flex;
		flex-direction: column;
		gap: 8px;
		min-height: 300px;
	}
	.lp-lane-hd {
		display: flex;
		align-items: center;
		gap: 8px;
		height: 36px;
		padding: 0 6px;
		font-size: 13px;
		font-weight: 600;
	}
	.lp-lane-hd span {
		font-weight: 400;
		font-size: 12px;
		color: var(--g-muted);
	}
	.lp-tile {
		display: flex;
		flex-direction: column;
		gap: 9px;
		padding: 11px 12px;
		border-radius: 8px;
		background: var(--g-tile);
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06);
	}
	.lp-tile .t {
		font-size: 13.5px;
		font-weight: 500;
		white-space: nowrap;
		overflow: hidden;
		text-overflow: ellipsis;
	}
	.lp-tile .m {
		display: flex;
		align-items: center;
		gap: 8px;
		font-size: 12px;
		color: var(--g-muted);
	}
	.chip {
		display: inline-flex;
		align-items: center;
		gap: 5px;
		height: 20px;
		padding: 0 7px 0 6px;
		border-radius: 5px;
		background: rgb(242 244 255 / 0.07);
		color: var(--g-ink-soft);
	}
	.chip i {
		width: 6px;
		height: 6px;
		border-radius: 50%;
	}
	.c1 {
		background: var(--mark-1);
	}
	.c2 {
		background: var(--mark-2);
	}
	.c3 {
		background: var(--mark-3);
	}
	.c4 {
		background: var(--mark-5);
	}
	.av {
		margin-left: auto;
		width: 20px;
		height: 20px;
		border-radius: 50%;
		display: grid;
		place-items: center;
		font-size: 9px;
		font-weight: 600;
		background: #2a3678;
		color: #cdd5ff;
	}
	.av--agent {
		border-radius: 5px;
		background: #4a2f1e;
		color: #ffc79e;
	}

	/* The moving card: from the foot of "In progress" to the foot of "Done",
	   lifted while it travels. Placed in the window's coordinates: window
	   padding 22 + lane padding 8, under the lane header and two cards. */
	.lp-tile--moving {
		position: absolute;
		top: 281px; /* header 56 + lanes 20 + lane 4 + title 36 + 8, then two 71px cards and gaps */
		left: calc(22px + (100% - 44px - 28px) / 3 + 14px + 8px);
		width: calc((100% - 44px - 28px) / 3 - 16px);
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.14),
			0 18px 30px rgb(0 0 0 / 0.45);
		background: #222a63;
		animation: travel 6s var(--g-ease) 1.4s infinite both;
	}

	/* ===== Points: one box, three columns ===== */
	.lp-points {
		max-width: 1072px;
		margin: 88px auto 0;
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		border: 1px solid var(--g-line);
		border-radius: 12px;
		background: rgb(255 255 255 / 0.02);
	}
	.lp-points > div {
		padding: 26px 28px 28px;
	}
	.lp-points > div + div {
		border-left: 1px solid var(--g-line);
	}
	.lp-points h2 {
		margin: 0;
		font: 600 16px/1.3 var(--font-ui);
		letter-spacing: -0.01em;
	}
	.lp-points p {
		margin: 8px 0 0;
		font-size: 14px;
		line-height: 1.6;
		color: var(--g-muted);
	}

	/* ===== Agents ===== */
	.lp-agents {
		max-width: 1072px;
		margin: 120px auto 0;
		padding: 0 0;
		display: grid;
		grid-template-columns: minmax(0, 5fr) minmax(0, 6fr);
		gap: 56px;
		align-items: center;
	}
	.lp-agents-copy h2 {
		margin: 16px 0 0;
		font: 800 40px/1.08 var(--font-ui);
		letter-spacing: -0.035em;
	}
	.lp-agents-copy p:not(.lp-cap) {
		margin: 16px 0 0;
		font-size: 15.5px;
		line-height: 1.65;
		color: var(--g-ink-soft);
	}
	.lp-agents-copy .lp-quiet {
		margin-top: 22px;
	}
	.lp-agents-copy code {
		padding: 1px 6px;
		border-radius: 4px;
		background: rgb(242 244 255 / 0.08);
		font: 500 0.88em var(--font-mono);
		color: var(--g-ink);
	}
	.lp-term {
		border-radius: 12px;
		background: #05071a;
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.08),
			0 40px 80px -30px rgb(0 0 0 / 0.8);
		overflow: hidden;
	}
	.lp-term-hd {
		height: 38px;
		display: flex;
		align-items: center;
		padding: 0 16px;
		border-bottom: 1px solid var(--g-line);
		font: 500 11px/1 var(--font-mono);
		letter-spacing: 0.14em;
		text-transform: uppercase;
		color: var(--g-muted);
	}
	.lp-term pre {
		margin: 0;
		padding: 18px 20px 20px;
		font: 400 13px/1.65 var(--font-mono);
		color: var(--g-ink-soft);
		overflow-x: auto;
	}
	.lp-term .p {
		color: var(--mark-1);
	}
	.lp-term .c {
		color: var(--g-ink);
	}
	.lp-term .d {
		color: var(--g-muted);
	}
	.lp-term .k {
		color: #b8a4ff;
	}
	.lp-term .h {
		color: var(--g-ink);
		font-weight: 700;
	}

	/* ===== Closer and footer ===== */
	.lp-closer {
		max-width: 1072px;
		margin: 120px auto 0;
		padding: 64px 24px;
		text-align: center;
		border-radius: 16px;
		background: radial-gradient(60% 80% at 50% 0%, rgb(66 99 235 / 0.22), transparent 70%), #19226a;
		box-shadow: inset 0 1px 0 rgb(255 255 255 / 0.12);
	}
	.lp-closer h2 {
		margin: 0;
		font: 800 clamp(30px, 4vw, 44px) / 1.08 var(--font-ui);
		letter-spacing: -0.035em;
		text-wrap: balance;
	}
	.lp-closer p {
		margin: 14px 0 0;
		font-size: 16px;
		color: var(--g-ink-soft);
	}
	.lp-closer .lp-cta {
		justify-content: center;
		margin-top: 28px;
	}
	.lp-foot {
		max-width: 1072px;
		margin: 0 auto;
		padding: 40px 0 48px;
		display: flex;
		align-items: center;
		gap: 24px;
		font-size: 13px;
	}
	.lp-foot a {
		color: var(--g-muted);
		text-decoration: none;
	}
	.lp-foot a:hover {
		color: var(--g-ink);
	}

	/* ===== Motion ===== */
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(16px);
		}
	}
	@keyframes slide-up {
		from {
			opacity: 0;
			transform: translateY(60px);
		}
	}
	@keyframes travel {
		0% {
			opacity: 0;
			transform: none;
		}
		8%,
		22% {
			opacity: 1;
			transform: none;
		}
		30% {
			opacity: 1;
			transform: translateY(-6px) scale(1.03) rotate(-1.5deg);
		}
		62% {
			opacity: 1;
			transform: translate(calc(100% + 30px), -6px) scale(1.03) rotate(-1.5deg);
		}
		72%,
		90% {
			opacity: 1;
			transform: translate(calc(100% + 30px), 0);
		}
		100% {
			opacity: 0;
			transform: translate(calc(100% + 30px), 0);
		}
	}

	/* ===== Narrow screens ===== */
	@media (max-width: 1120px) {
		.lp-points,
		.lp-agents,
		.lp-closer,
		.lp-foot {
			margin-left: 24px;
			margin-right: 24px;
		}
	}
	@media (max-width: 860px) {
		.lp-bar nav a:not(.lp-go) {
			display: none;
		}
		.lp-hero {
			padding-top: 64px;
		}
		.lp-lede {
			font-size: 16px;
		}
		/* On a phone the board shows its middle column, as the app does. */
		.lp-lanes {
			grid-template-columns: minmax(0, 1fr);
		}
		.lp-lane:not(:nth-child(2)) {
			display: none;
		}
		.lp-lane {
			min-height: 0;
		}
		.lp-window-hd .pill:not(.pill--fill) {
			display: none;
		}
		.lp-tile--moving {
			display: none;
		}
		.lp-points {
			grid-template-columns: minmax(0, 1fr);
			margin-top: 56px;
		}
		.lp-points > div + div {
			border-left: 0;
			border-top: 1px solid var(--g-line);
		}
		.lp-agents {
			grid-template-columns: minmax(0, 1fr);
			gap: 32px;
			margin-top: 80px;
		}
		.lp-agents-copy h2 {
			font-size: 32px;
		}
		.lp-term pre {
			padding: 16px;
			font-size: 11.5px;
			white-space: pre-wrap;
		}
		.dots {
			display: none;
		}
		.lp-window-hd {
			white-space: nowrap;
		}
		.lp-closer {
			margin-top: 80px;
			padding: 48px 22px;
		}
		.lp-foot {
			flex-wrap: wrap;
			gap: 14px 20px;
		}
		.lp-foot .sp {
			flex-basis: 100%;
			height: 0;
		}
	}

	@media (prefers-reduced-motion: reduce) {
		.lp-hero,
		.lp-shot,
		.lp-tile--moving {
			animation: none !important;
		}
		.lp-go,
		.lp-arrow {
			transition: none;
		}
	}
</style>
