<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { routes } from '$lib/routes';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const enter = $derived(data.signedIn ? routes.overview() : routes.login());
	const enterLabel = $derived(data.signedIn ? 'Open hashboard' : 'Sign in');

	const repoUrl = 'https://github.com/cryguy/hashboard';
</script>

<svelte:head>
	<title>hashboard — fast boards, real documents, agents as users</title>
	<meta
		name="description"
		content="A self-hosted board app for one box and a handful of people. Fast, markdown-native, and built so AI agents are first-class users rather than an integration."
	/>
</svelte:head>

<header class="mktbar">
	<a class="wordmark" aria-label="hashboard" href={routes.landing()} style="width:auto">
		<span class="wm-hash" aria-hidden="true">#</span>Board
	</a>
	<nav>
		<a href="/api/docs" rel="external">API docs</a>
		<a href="#agents">API &amp; MCP</a>
		<a href="#selfhost">Self-host</a>
		<a class="src" href={repoUrl}><Icon name="github" /> Source</a>
		<!-- Neutral on purpose. The nav is sticky, so an accent fill here would
		     sit on screen alongside the hero's and the closer's. On a long page
		     the rule is one accent per VIEWPORT, not one per document. -->
		<a class="btn btn--sm" href={enter}>{enterLabel}</a>
	</nav>
</header>

<div class="wrap">
	<div class="hero">
		<div class="herobrand" aria-hidden="true"><span class="wm-hash">#</span>Board</div>
		<div class="eyebrow">Self-hosted · SvelteKit + SQLite · one process</div>
		<h1>Fast boards. Real documents.<br />Agents as users.</h1>
		<p class="lede">
			A board app for one box and a handful of people. Trello is sluggish, its card descriptions are
			crippled markdown, and its API is an afterthought. hashboard fixes those three things and
			deliberately adds nothing else.
		</p>
		<div class="cta">
			<a class="btn btn--primary" href={enter}>{enterLabel} <Icon name="arrow" /></a>
			<a class="btn" href="#selfhost">Run your own</a>
		</div>
	</div>

	<!-- Three claims, no icons, no cards. Each is a sentence that has to survive
	     on its own — an icon beside each would be decoration standing in for an
	     argument. -->
	<div class="claims">
		<div>
			<span class="num">01</span>
			<h3>Speed over features</h3>
			<p>
				Server-rendered, small payloads, no power-up sprawl. Every proposed feature is weighed
				against whether it makes the board slower to open.
			</p>
		</div>
		<div>
			<span class="num">02</span>
			<h3>Descriptions are documents</h3>
			<p>
				A card's description is a full markdown document with revisions — and standalone documents
				live alongside boards, for the things that aren't tasks.
			</p>
		</div>
		<div>
			<span class="num">03</span>
			<h3>Agents are principals</h3>
			<p>
				Not a webhook, not an integration. An agent is a user with its own identity, its own
				attribution in the activity feed, and cards assigned to it.
			</p>
		</div>
	</div>

	<section class="band">
		<div class="two two--wide">
			<div>
				<h2 class="bandh">The description is the document</h2>
				<p class="say">
					In Trello, a card description is a text box that half-supports markdown and forgets your
					formatting. Here it's a real document: headings, tables, task lists, code — with a
					version, a revision history, and its own URL.
				</p>
				<p class="say">
					The same table backs standalone documents, so a spec or a set of notes is a first-class
					object that doesn't need to pretend to be a task. Both are edited in the same editor,
					because they're the same thing.
				</p>
				<p class="say">
					You write markdown and see the document: typing <code class="tag-mono">## </code>
					makes a heading, <code class="tag-mono">- [ ] </code> makes a checkbox, and what gets stored
					is still markdown.
				</p>
			</div>

			<div class="panel" style="overflow:hidden">
				<div class="panel-hd">
					<h2>Ship the MCP layer</h2>
					<span class="sp"></span>
					<span class="tag-mono">v7</span>
				</div>
				<div style="padding:var(--space-5)">
					<div class="prose" style="font-size:var(--text-base)">
						<p>
							The MCP endpoint is mounted in the same process at <code>/mcp</code> and speaks
							<strong>stateless streamable HTTP</strong>.
						</p>
						<h3 style="margin-top:var(--space-5)">Open questions</h3>
						<ul class="tasks">
							<li class="task">
								<span class="box box--on"><Icon name="check" /></span>
								<span class="done">Fresh server per POST?</span>
							</li>
							<li class="task">
								<span class="box"></span>
								<span>Is an OAuth flow ever worth it?</span>
							</li>
						</ul>
						<blockquote style="margin-top:var(--space-4)">One renderer, three surfaces.</blockquote>
					</div>
				</div>
			</div>
		</div>
	</section>

	<section class="band" id="agents">
		<div class="two two--wide">
			<div>
				<h2 class="bandh">Every URL already speaks markdown</h2>
				<p class="say">
					Boards, cards and documents are each one canonical address that serves three renditions. A
					browser gets the page. An agent gets markdown. A script gets JSON. Append <code
						class="tag-mono">.md</code
					> to any URL and read it in a terminal.
				</p>
				<p class="say">
					The <code class="tag-mono">version</code> in the frontmatter is the same one you send back
					as <code class="tag-mono">baseVersion</code>. If someone saved in between, you get a
					<code class="tag-mono">409</code> carrying the current version instead of silently clobbering
					their work.
				</p>
			</div>

			<div class="term">
				<div class="term-hd"><i></i> curl</div>
				<pre><span class="pr">$</span> <span class="cmd"
						>curl -sH "Authorization: Bearer hb_a3f9c21e…" \
       https://hashboard.example.com/cards/9f3a2b.md</span
					>

<span class="dim">---</span>
<span class="key">id:</span> 9f3a2b
<span class="key">type:</span> card
<span class="key">version:</span> 7
<span class="key">board:</span> hashboard v1
<span class="key">assignees:</span> [claude, ren]
<span class="dim">---</span>

<span class="key"># Ship the MCP layer</span>

The MCP endpoint is mounted in the same process at
`/mcp` and speaks stateless streamable HTTP.

## Open questions

- [x] Fresh server per POST, or one long-lived instance?
- [ ] Does claude.ai's connector UI justify OAuth?
</pre>
			</div>
		</div>

		<div class="two" style="margin-top:var(--space-12)">
			<div>
				<h2 class="bandh bandh--sm">Three ways in, one service layer</h2>
				<dl class="kv" style="margin-top:var(--space-4)">
					<dt>/api/v1</dt>
					<dd>REST, bearer-authed, with a generated OpenAPI spec and self-hosted docs.</dd>
					<dt>/mcp</dt>
					<dd>Model Context Protocol over streamable HTTP. 25 tools, same auth, same services.</dd>
					<dt>/llms.txt</dt>
					<dd>An agent-oriented overview, rendered from the same registry as the spec.</dd>
				</dl>
				<p class="say" style="margin-top:var(--space-5);font-size:var(--text-base)">
					Page loads, REST handlers and MCP tools are all thin adapters over one service layer. A
					capability can't exist on one surface and be missing from another.
				</p>
			</div>

			<div>
				<h2 class="bandh bandh--sm">Attribution is not a footnote</h2>
				<div class="panel" style="margin-top:var(--space-4)">
					<div style="padding:var(--space-2) var(--space-4)">
						<div class="feed">
							<div class="ev">
								<span class="pr pr--agent">CL</span>
								<span class="txt"
									><b>claude</b> moved <em>Ship the MCP layer</em> to In progress</span
								>
								<span class="when">14:02</span>
							</div>
							<div class="ev">
								<span class="pr pr--agent">CL</span>
								<span class="txt"><b>claude</b> edited the description · v6 → v7</span>
								<span class="when">13:58</span>
							</div>
							<div class="ev">
								<span class="pr pr--human">AD</span>
								<span class="txt"><b>Ada</b> commented</span>
								<span class="when">13:41</span>
							</div>
							<div class="ev">
								<span class="pr pr--human">RN</span>
								<span class="txt"><b>Ren</b> created <em>Rate-limit bearer tokens</em></span>
								<span class="when">11:20</span>
							</div>
						</div>
					</div>
				</div>
				<p class="say" style="margin-top:var(--space-4);font-size:var(--text-base)">
					An agent acts with its owner's permissions but signs its own name. You can always tell who
					did what, and revoking one token doesn't take a person's account with it.
				</p>
			</div>
		</div>
	</section>

	<section class="band" id="selfhost">
		<div class="two two--wide">
			<div>
				<h2 class="bandh">One process, one file, one box</h2>
				<p class="say">
					SvelteKit behind adapter-node, SQLite in WAL mode, and nothing else to keep alive. No
					queue, no cache layer, no second service. Back it up with one
					<code class="tag-mono">VACUUM INTO</code> — no downtime, one consistent file out.
				</p>
				<p class="say">
					Sign-in is yours to choose: delegate it to an OIDC provider you already run, use local
					accounts with invite-gated registration, or both on the same instance. Agents never use
					either — they authenticate with bearer tokens, and sessions are humans-only.
				</p>
			</div>

			<div class="term">
				<div class="term-hd"><i></i> deploy</div>
				<pre><span class="pr">$</span> <span class="cmd">npm run build</span>
<span class="dim">  vite build → build/</span>

<span class="pr">$</span> <span class="cmd">npm run db:migrate</span>
<span class="dim">  applied 3 migrations</span>

<span class="pr">$</span> <span class="cmd">node --env-file=.env build/index.js</span>
<span class="dim">  listening on :3000</span>
</pre>
			</div>
		</div>
	</section>

	<div class="closer">
		<h2>It is a board. It does not want to be a platform.</h2>
		<p>
			No automations, no power-ups, no plugin marketplace. If it isn't a board, a card, a document
			or an agent, it probably isn't going in.
		</p>
		<div class="cta">
			<a class="btn btn--primary" href={enter}>{enterLabel} <Icon name="arrow" /></a>
			<a class="btn" href="/api/docs" rel="external">Read the API docs</a>
		</div>
	</div>

	<footer class="mkt">
		<span class="fbrand"><span class="wm-hash" aria-hidden="true">#</span>Board</span>
		<span class="sp"></span>
		<a href="#agents">API</a>
		<a href="/llms.txt" rel="external">llms.txt</a>
		<a class="src" href={repoUrl}><Icon name="github" /> Source</a>
		<a href={enter}>{enterLabel}</a>
	</footer>
</div>

<style>
	/* ------------------------------------------------------------------------
	   Landing page. This and sign-in are the two places the design rule
	   "restraint in the chrome buys permission for the mark" pays out — so the
	   wordmark gets display scale here and the type is still on the same 4px
	   grid and the same scale as the app. No gradient anywhere except the
	   mark's hash itself.
	   --------------------------------------------------------------------- */
	.mktbar {
		position: sticky;
		top: 0;
		z-index: 40;
		display: flex;
		align-items: center;
		gap: var(--space-4);
		padding: var(--space-3) var(--space-6);
		background: color-mix(in srgb, var(--ground) 88%, transparent);
		backdrop-filter: blur(10px);
		border-bottom: 1px solid var(--line);
	}
	.mktbar nav {
		display: flex;
		align-items: center;
		gap: var(--space-5);
		margin-left: auto;
	}
	.mktbar nav a {
		color: var(--ink-2);
		text-decoration: none;
		font-size: var(--text-base);
	}
	.mktbar nav a:hover {
		color: var(--ink);
	}

	/* Icon.svelte emits an unsized svg by design, so the container sizes it —
	   and `:global` is mandatory, not stylistic: the svg comes from a child
	   component, which never carries this component's scoping class, so a bare
	   `.src svg` matches nothing and the mark falls back to the SVG default of
	   300×150. In `em` rather than the usual px because this same link appears
	   twice at two type sizes — the nav's 13.5px and the footer's 12.5px — so
	   one rule keeps the mark proportional to whichever label it sits beside. */
	.src {
		display: inline-flex;
		align-items: center;
		gap: var(--space-2);
	}
	.src :global(svg) {
		width: 1em;
		height: 1em;
	}

	.wrap {
		max-width: 1080px;
		margin: 0 auto;
		padding: 0 var(--space-6);
	}

	.hero {
		text-align: center;
		padding: var(--space-16) 0 var(--space-12);
	}
	.herobrand {
		font: 700 var(--text-2xl) / 1 var(--font-display);
		letter-spacing: var(--tracking-display);
		margin-bottom: var(--space-5);
	}
	.eyebrow {
		font: 600 var(--text-2xs) / 1 var(--font-ui);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
		color: var(--ink-3);
		margin-bottom: var(--space-4);
	}
	.hero h1 {
		font: 600 var(--text-3xl) / 1.06 var(--font-display);
		letter-spacing: var(--tracking-display);
		text-wrap: balance;
		margin-bottom: var(--space-5);
	}
	.hero .lede {
		font: 400 var(--text-md) / var(--leading-prose) var(--font-ui);
		color: var(--ink-2);
		max-width: 60ch;
		margin: 0 auto var(--space-8);
		text-wrap: pretty;
	}
	.cta {
		display: flex;
		gap: var(--space-3);
		justify-content: center;
	}

	.claims {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: var(--space-8);
		padding: var(--space-8) 0;
		border-top: 1px solid var(--line);
		border-bottom: 1px solid var(--line);
	}
	.claims h3 {
		font: 600 var(--text-md) / 1.3 var(--font-display);
		letter-spacing: var(--tracking-display);
		margin-bottom: var(--space-2);
	}
	.claims p {
		color: var(--ink-2);
		font-size: var(--text-base);
		line-height: var(--leading-prose);
		text-wrap: pretty;
	}
	.claims .num {
		font: 400 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
		display: block;
		margin-bottom: var(--space-3);
	}

	section.band {
		padding: var(--space-16) 0;
		border-bottom: 1px solid var(--line);
	}
	/* Classed, not `.band h2`. That tag selector ties with app.css's
	   `.panel-hd h2` on specificity and wins on source order, so it captured the
	   heading inside the embedded document preview and rendered it as a 32px
	   uppercase slab. Page rules must not reach into shared components. */
	.bandh {
		font: 600 var(--text-2xl) / 1.14 var(--font-display);
		letter-spacing: var(--tracking-display);
		text-wrap: balance;
		margin-bottom: var(--space-4);
		max-width: 22ch;
	}
	.bandh--sm {
		font-size: var(--text-lg);
		max-width: none;
	}
	.band .say {
		color: var(--ink-2);
		font: 400 var(--text-md) / var(--leading-prose) var(--font-ui);
		max-width: 58ch;
		text-wrap: pretty;
	}
	.band .say + .say {
		margin-top: var(--space-4);
	}
	.two {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--space-10);
		align-items: start;
	}
	.two--wide {
		grid-template-columns: 0.85fr 1.15fr;
	}

	/* A terminal is machine output, so it is mono by the same rule that keeps
	   mono out of prose. */
	.term {
		background: var(--ground);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		overflow: hidden;
		box-shadow: var(--elevation);
	}
	.term-hd {
		display: flex;
		align-items: center;
		gap: var(--space-2);
		padding: var(--space-2) var(--space-3);
		background: var(--raised);
		border-bottom: 1px solid var(--line);
		font: 400 var(--text-2xs) / 1 var(--font-mono);
		color: var(--ink-3);
	}
	.term-hd i {
		width: 8px;
		height: 8px;
		border-radius: var(--radius-full);
		background: var(--line-strong);
	}
	.term pre {
		margin: 0;
		padding: var(--space-4);
		font: 400 var(--text-xs) / 1.75 var(--font-mono);
		color: var(--ink-2);
		overflow-x: auto;
	}
	.term :global(.cmd) {
		color: var(--ink);
	}
	.term :global(.pr) {
		color: var(--accent);
		display: inline;
		width: auto;
		height: auto;
		background: none;
		border: none;
		font: inherit;
	}
	.term :global(.dim) {
		color: var(--ink-3);
	}
	.term :global(.key) {
		color: var(--ink);
	}

	.kv {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: var(--space-2) var(--space-5);
		font-size: var(--text-base);
	}
	.kv dt {
		font: 400 var(--text-xs) / 1.7 var(--font-mono);
		color: var(--ink-3);
	}
	.kv dd {
		margin: 0;
		color: var(--ink-2);
		line-height: var(--leading-ui);
	}

	.closer {
		text-align: center;
		padding: var(--space-16) 0;
	}
	.closer h2 {
		font: 600 var(--text-2xl) / 1.15 var(--font-display);
		letter-spacing: var(--tracking-display);
		margin-bottom: var(--space-4);
	}
	.closer p {
		color: var(--ink-2);
		max-width: 52ch;
		margin: 0 auto var(--space-6);
		line-height: var(--leading-prose);
		text-wrap: pretty;
	}

	footer.mkt {
		padding: var(--space-8) 0 var(--space-12);
		border-top: 1px solid var(--line);
		display: flex;
		align-items: center;
		gap: var(--space-4);
		color: var(--ink-3);
		font-size: var(--text-sm);
	}
	footer.mkt .fbrand {
		font: 600 var(--text-sm) / 1 var(--font-display);
		letter-spacing: var(--tracking-display);
		color: var(--ink-2);
	}
	footer.mkt a {
		color: var(--ink-2);
		text-decoration: none;
	}
	footer.mkt a:hover {
		color: var(--accent);
	}

	@media (max-width: 900px) {
		.claims,
		.two,
		.two--wide {
			grid-template-columns: 1fr;
			gap: var(--space-6);
		}
	}
</style>
