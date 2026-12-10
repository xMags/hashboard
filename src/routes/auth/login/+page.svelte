<script lang="ts">
	import { api, ApiError } from '$lib/api';
	import Icon from '$lib/components/Icon.svelte';
	import { page } from '$app/state';
	import { routes } from '$lib/routes';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Open on the form that can actually get you in. Read once; the user owns
	// it after that. Two register-first cases: a fresh instance (bootstrap),
	// and an OIDC-provisioned instance that opened registration while no local
	// account exists yet: there, a sign-in form is a dead end and the switch
	// below never renders (it needs loginAvailable), so register must be the
	// entry.
	let mode = $state<'signin' | 'register'>(
		untrack(() =>
			data.local.bootstrap || (data.local.registrationOpen && !data.local.loginAvailable)
				? 'register'
				: 'signin'
		)
	);

	let username = $state('');
	let password = $state('');
	let displayName = $state('');
	let inviteCode = $state('');
	let busy = $state(false);
	let failure = $state<string | null>(null);

	async function submit(event: SubmitEvent) {
		event.preventDefault();
		if (busy) return;
		busy = true;
		failure = null;
		try {
			if (mode === 'signin') {
				await api.post('/auth/login', { username, password });
			} else {
				await api.post('/auth/register', {
					username,
					password,
					displayName: displayName.trim() || undefined,
					inviteCode: inviteCode.trim() || undefined
				});
			}
			// Both endpoints set the session cookie; a full navigation makes the
			// server re-render the shell with an actor rather than patching it in.
			location.href = data.redirectTo;
		} catch (error) {
			failure = error instanceof ApiError ? error.message : 'Something went wrong. Try again.';
			busy = false;
		}
	}

	const oidcHref = $derived(`/auth/oidc?redirectTo=${encodeURIComponent(data.redirectTo)}`);
	const addonHref = $derived(
		data.addon ? `/auth/${data.addon.id}?redirectTo=${encodeURIComponent(data.redirectTo)}` : ''
	);
	const delegated = $derived(data.addon !== null || data.oidc !== null);
	// Leaving for the sign-in service or the IdP is a navigation the page can't watch,
	// so the click itself flips the stage into its working state.
	let leaving = $state(false);
	const working = $derived(busy || leaving);
	const canSubmit = $derived(username.trim().length > 0 && password.length > 0 && !busy);

	// The showpiece is not for copying: no selecting, copying or context menu
	// anywhere on the page EXCEPT the form fields, where right-click paste and
	// copying from a field are how people use password managers.
	function isField(target: EventTarget | null): boolean {
		return target instanceof Element && target.closest('input, textarea') !== null;
	}
	function blockOutsideFields(event: Event): void {
		if (!isField(event.target)) event.preventDefault();
	}
</script>

<svelte:document oncontextmenu={blockOutsideFields} oncopy={blockOutsideFields} />

<svelte:head
	><title>{mode === 'register' ? 'Create account' : 'Sign in'} · hashboard</title></svelte:head
>

<!-- The sign-in screen is a showpiece: always dark, whatever the theme, so it
     pins the dark tokens for everything inside it. -->
<main class="gate" data-theme="dark">
	<div class="stage" data-state={working ? 'opening' : 'idle'}>
		<div class="deck">
			<!-- A board slides out from behind the card, one card moving across
			     it. Decorative: the card names the page. -->
			<div class="slot" aria-hidden="true">
				<div class="slab">
					<div class="slab-hd">
						<svg class="slab-mark" viewBox="0 0 24 24">
							<defs>
								<linearGradient id="gate-grad" x1="0" y1="0" x2="1" y2="1">
									<stop offset="0" style="stop-color: var(--mark-1)" />
									<stop offset=".35" style="stop-color: var(--mark-2)" />
									<stop offset=".7" style="stop-color: var(--mark-3)" />
									<stop offset="1" style="stop-color: var(--mark-5)" />
								</linearGradient>
							</defs>
							<path d="M9 3 7 21M17 3l-2 18M4 8.5h16.5M3.5 15.5H20" stroke="url(#gate-grad)" />
						</svg>
						<i class="bar bar--title"></i>
						<i class="bar bar--short"></i>
					</div>
					<div class="cols">
						{#each [[1, 3, 4], [2, 5], [3, 1]] as tones, c (c)}
							<div class="lane">
								<i class="bar bar--col"></i>
								{#each tones as tone, k (k)}
									<div class="tile">
										<i class="lbl m{tone}"></i><i class="ln"></i><i class="ln ln--s"></i>
									</div>
								{/each}
							</div>
						{/each}
					</div>
					<div class="tile tile--moving">
						<i class="lbl m4"></i><i class="ln"></i><i class="ln ln--s"></i>
					</div>
				</div>
			</div>

			<section class="sleeve" aria-labelledby="gate-title">
				<div class="cap">
					<span>Invite only</span>
					<span>{data.addon?.caption ?? page.url.host}</span>
				</div>

				<!-- The wordmark: the gradient # stands for "hash". Screen readers get
				     the full name from the hidden word instead of the symbol. -->
				<h1 class="title" id="gate-title">
					<span class="title-hash" aria-hidden="true">#</span><span class="sr-only">hash</span>board
				</h1>
				<p class="tagline">Boards and documents, for people and agents.</p>
				<ul class="feats" aria-label="What you can do">
					<li><Icon name="board" />Boards</li>
					<li><Icon name="doc" />Documents</li>
					<li><Icon name="bot" />Agents</li>
					<li><Icon name="key" />API</li>
				</ul>

				<div class="notes">
					{#if data.local.bootstrap}
						<div class="note">
							<Icon name="info" />
							<span
								>This instance has no users yet. The first account becomes its administrator.</span
							>
						</div>
					{/if}
					{#if data.expired}
						<div class="note">
							<Icon name="info" />
							<span>Your session expired. Sign in to pick up where you left off.</span>
						</div>
					{/if}
					{#if data.reset}
						<div class="note">
							<Icon name="info" />
							<span
								>Your password was changed, which signed out every session. Sign in with the new
								one.</span
							>
						</div>
					{/if}
					{#if data.failed}
						<div class="note note--bad">
							<Icon name="warn" />
							<span>Sign-in didn't complete. Nothing was signed in, so it's safe to try again.</span
							>
						</div>
					{/if}
					{#if data.addonFailure}
						<div class="note note--bad">
							<Icon name="warn" />
							<span><b>{data.addonFailure.title}</b> {data.addonFailure.detail}</span>
						</div>
					{/if}
					{#if failure}
						<div class="note note--bad" role="alert">
							<Icon name="warn" />
							<span
								><b>{mode === 'signin' ? "Couldn't sign in." : "Couldn't create the account."}</b>
								{failure}</span
							>
						</div>
					{/if}
					{#if !delegated && !data.local.loginAvailable && !data.local.registrationOpen}
						<div class="note note--bad">
							<Icon name="warn" />
							<span>No sign-in method is set up on this instance yet.</span>
						</div>
					{/if}
				</div>
				<!-- Cards travelling through three columns to done; gives way to any
				     note above, so the card never carries both. Decorative. -->
				<div class="flow" aria-hidden="true">
					<Icon name="board" />
					<span class="flow-cols">
						{#each [0, 1, 2] as col (col)}
							<span class="flow-col">
								{#each [0, 1, 2, 3, 4, 5] as row (row)}<i style:--i={col * 6 + row}></i>{/each}
							</span>
						{/each}
					</span>
					<Icon name="check" />
				</div>

				<div class="ways">
					{#if data.addon}
						<a class="go" href={addonHref} rel="external" onclick={() => (leaving = true)}>
							{#if data.addon.logo}
								<img
									class="go-mark"
									src={data.addon.logo.src}
									alt=""
									width={data.addon.logo.width}
									height={data.addon.logo.height}
								/>
							{/if}
							{leaving ? data.addon.pendingLabel : data.addon.label}
							{@render arrow()}
						</a>
					{/if}

					{#if data.oidc}
						<a
							class="go"
							class:go--quiet={data.addon !== null}
							href={oidcHref}
							rel="external"
							onclick={() => (leaving = true)}
						>
							Continue with single sign-on
							{#if data.oidc.issuerHost}<span class="where">{data.oidc.issuerHost}</span>{/if}
							{@render arrow()}
						</a>
					{/if}

					{#if data.local.loginAvailable || data.local.registrationOpen}
						{#if delegated}<div class="divider">or</div>{/if}

						<form class="form" onsubmit={submit}>
							<div class="field">
								<label for="username">Username</label>
								<input
									class="input"
									id="username"
									bind:value={username}
									autocomplete="username"
									required
								/>
								{#if mode === 'register'}
									<span class="hint">3 to 32 characters: lowercase letters, digits, _ or -</span>
								{/if}
							</div>

							{#if mode === 'register'}
								<div class="field">
									<label for="display-name">Display name</label>
									<input
										class="input"
										id="display-name"
										bind:value={displayName}
										placeholder="Optional"
									/>
								</div>
							{/if}

							<div class="field">
								<label for="pw">Password</label>
								<input
									class="input"
									id="pw"
									type="password"
									bind:value={password}
									autocomplete={mode === 'signin' ? 'current-password' : 'new-password'}
									required
								/>
								{#if mode === 'register'}<span class="hint">At least 8 characters.</span>{/if}
							</div>

							{#if mode === 'register' && data.local.inviteRequired}
								<div class="field">
									<label for="invite">Invite code</label>
									<input class="input" id="invite" bind:value={inviteCode} required />
								</div>
							{/if}

							<!-- The light button is the way in; with a delegated
							     button above it, this one steps back. -->
							<button class="go" class:go--quiet={delegated} type="submit" disabled={!canSubmit}>
								{mode === 'signin' ? 'Sign in' : 'Create account'}
								{@render arrow()}
							</button>
						</form>
					{/if}
				</div>

				<div class="cap cap--foot">
					<span class="status">
						{#if working}<i></i>Signing in{:else}© 2026 shy{/if}
					</span>
					{#if data.local.registrationOpen && data.local.loginAvailable}
						<button
							class="metalink"
							type="button"
							onclick={() => {
								mode = mode === 'signin' ? 'register' : 'signin';
								failure = null;
							}}
						>
							{mode === 'signin' ? 'Create an account' : 'I have an account'}
						</button>
					{:else}
						<a class="metalink" href={routes.landing()}>About hashboard</a>
					{/if}
				</div>
			</section>
		</div>

		{#if data.addon?.note}
			<p class="help">{data.addon.note}</p>
		{:else if delegated && !data.local.bootstrap}
			<p class="help">New here? Your account is created the first time you sign in.</p>
		{/if}
	</div>
</main>

{#snippet arrow()}
	<svg class="go-arrow" viewBox="0 0 24 24" aria-hidden="true"><path d="M7 17 17 7M8 7h9v9" /></svg>
{/snippet}

<style>
	/* Local colours: the screen is always dark and its card is the brand's
	   indigo, so these sit outside the theme tokens on purpose. Same lifted
	   ground as the landing page's dark theme. Lowest text contrast on the
	   card: --g-muted 5.2:1. */
	.gate {
		user-select: none;
		-webkit-user-select: none;
		--g-ground: #10163f;
		--g-card: #232e86;
		--g-ink: #f2f4ff;
		--g-ink-soft: #d5dbff;
		--g-label: #c3cbff;
		--g-muted: #a2abd4;
		--g-bad: #ff8f87;
		--g-ease: cubic-bezier(0.2, 0.8, 0.2, 1);
		min-height: 100vh;
		min-height: 100dvh;
		overflow-x: hidden;
		color: var(--g-ink);
		background: var(--g-ground);
	}

	.stage {
		position: relative;
		min-height: 100vh;
		min-height: 100dvh;
		padding: 48px 24px;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: 32px;
		background:
			radial-gradient(40% 36% at 64% 46%, rgb(186 83 251 / 0.08), transparent 70%),
			radial-gradient(60% 55% at 50% 45%, #1f2a6c 0%, var(--g-ground) 72%);
	}
	/* Board paper: a faint dot grid, fading out toward the edges. */
	.stage::before {
		content: '';
		position: absolute;
		inset: 0;
		background-image: radial-gradient(circle, rgb(242 244 255 / 0.09) 1px, transparent 1.5px);
		background-size: 24px 24px;
		mask-image: radial-gradient(60% 60% at 50% 45%, #000 20%, transparent 80%);
		pointer-events: none;
	}

	/* The deck holds the card (in flow) and the board behind it (absolute). */
	.deck {
		position: relative;
		z-index: 1;
		width: 800px;
		padding: 20px 0;
		flex-shrink: 0;
	}

	/* ===== The board ===== */
	.slot {
		position: absolute;
		left: 300px;
		top: 40px;
		width: 460px;
		height: 460px;
		transition: translate 0.6s var(--g-ease);
		animation: slide 1.2s var(--g-ease) 0.3s both;
	}
	.slab {
		position: absolute;
		inset: 0;
		border-radius: 26px;
		padding: 22px;
		background: linear-gradient(150deg, rgb(255 255 255 / 0.07), transparent 40%), #171e55;
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.08),
			inset 0 1px 0 rgb(255 255 255 / 0.1),
			0 34px 70px rgb(0 0 0 / 0.6);
		rotate: 5deg;
	}
	.slab-hd {
		display: flex;
		align-items: center;
		gap: 10px;
		height: 30px;
		margin-bottom: 16px;
		padding: 0 4px;
		/* The board's left third sits behind the card on wide screens, so the
		   mark goes where it can be seen. */
		flex-direction: row-reverse;
	}
	.slab-mark {
		width: 26px;
		height: 26px;
		fill: none;
		stroke-width: 2.6;
		stroke-linecap: round;
		flex: 0 0 auto;
	}
	.bar {
		display: block;
		height: 8px;
		border-radius: 4px;
		background: rgb(242 244 255 / 0.22);
	}
	.bar--title {
		width: 120px;
		height: 10px;
		background: rgb(242 244 255 / 0.5);
	}
	.bar--short {
		width: 54px;
	}
	.bar--col {
		width: 48%;
		margin: 4px 4px 12px;
		background: rgb(242 244 255 / 0.3);
	}
	.cols {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 10px;
		height: calc(100% - 46px);
	}
	.lane {
		border-radius: 12px;
		padding: 8px;
		background: rgb(255 255 255 / 0.035);
		display: flex;
		flex-direction: column;
		gap: 8px;
	}
	.tile {
		border-radius: 8px;
		padding: 10px;
		background: #252d6e;
		box-shadow: inset 0 0 0 1px rgb(255 255 255 / 0.06);
		display: flex;
		flex-direction: column;
		gap: 7px;
	}
	.lbl {
		display: block;
		width: 34px;
		height: 7px;
		border-radius: 4px;
	}
	.m1 {
		background: var(--mark-1);
	}
	.m2 {
		background: var(--mark-2);
	}
	.m3 {
		background: var(--mark-3);
	}
	.m4 {
		background: var(--mark-4);
	}
	.m5 {
		background: var(--mark-5);
	}
	.ln {
		display: block;
		height: 6px;
		border-radius: 3px;
		background: rgb(242 244 255 / 0.28);
	}
	.ln--s {
		width: 60%;
		background: rgb(242 244 255 / 0.16);
	}

	/* One card keeps moving from the middle column to the last, lifted while
	   it travels. Its left/top place it under the middle column's two cards:
	   slab padding 22 + header 46 + lane padding 8 + lane title 24, then two
	   53px cards with 8px gaps. */
	.tile--moving {
		position: absolute;
		left: calc(22px + (100% - 64px) / 3 + 10px + 8px);
		width: calc((100% - 64px) / 3 - 16px);
		top: 222px;
		box-shadow:
			inset 0 0 0 1px rgb(255 255 255 / 0.14),
			0 18px 30px rgb(0 0 0 / 0.45);
		background: #2e377f;
		animation: travel 5.2s var(--g-ease) 1.6s infinite both;
	}
	.stage[data-state='opening'] .tile--moving {
		animation-duration: 1.6s;
		animation-delay: 0s;
	}

	/* ===== Card ===== */
	.sleeve {
		position: relative;
		z-index: 2;
		width: 480px;
		min-height: 480px;
		padding: 36px;
		display: flex;
		flex-direction: column;
		border-radius: 4px;
		background: linear-gradient(160deg, rgb(255 255 255 / 0.08), transparent 40%), var(--g-card);
		box-shadow:
			inset 0 1px 0 rgb(255 255 255 / 0.12),
			0 50px 90px -20px rgb(0 0 0 / 0.7),
			0 18px 36px rgb(0 0 0 / 0.35);
		container-type: inline-size;
		animation: rise 0.7s var(--g-ease) both;
	}
	.cap {
		display: flex;
		justify-content: space-between;
		align-items: center;
		gap: 12px;
		font: 500 11.5px/1.2 var(--font-mono);
		letter-spacing: 0.16em;
		text-transform: uppercase;
		color: var(--g-label);
	}
	.cap--foot {
		padding-top: 24px;
		font-size: 10.5px;
	}
	.status {
		display: flex;
		align-items: center;
		gap: 8px;
	}
	.status i {
		width: 7px;
		height: 7px;
		border-radius: 50%;
		background: var(--g-label);
	}
	.stage[data-state='opening'] .status i {
		background: var(--mark-1);
		animation: blink 1.2s ease-in-out infinite;
	}
	.metalink {
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		color: inherit;
		background: none;
		border: 0;
		padding: 0;
		cursor: pointer;
		text-decoration: none;
		border-bottom: 1px solid rgb(195 203 255 / 0.4);
		transition:
			color 0.2s ease,
			border-color 0.2s ease;
	}
	.metalink:hover {
		color: var(--g-ink);
		border-color: var(--g-ink);
	}

	.title {
		margin: 40px 0 0;
		font: 800 min(60px, 14cqi) / 1 var(--font-ui);
		letter-spacing: -0.04em;
		white-space: nowrap;
		color: var(--g-ink);
	}
	.title-hash {
		display: inline-block;
		margin-right: 0.06em;
		background: linear-gradient(
			135deg,
			var(--mark-1),
			var(--mark-2) 35%,
			var(--mark-3) 70%,
			var(--mark-5)
		);
		background-clip: text;
		-webkit-background-clip: text;
		color: transparent;
	}
	.tagline {
		margin: 14px 0 0;
		font-size: 15px;
		line-height: 1.45;
		color: var(--g-ink-soft);
		text-wrap: balance;
	}

	/* What hashboard is for, as four quiet chips. */
	.feats {
		display: flex;
		flex-wrap: wrap;
		gap: 8px;
		margin: 20px 0 0;
		padding: 0;
		list-style: none;
	}
	.feats li {
		display: inline-flex;
		align-items: center;
		gap: 7px;
		height: 30px;
		padding: 0 11px;
		border-radius: 6px;
		box-shadow: inset 0 0 0 1px rgb(242 244 255 / 0.2);
		background: rgb(242 244 255 / 0.05);
		color: var(--g-ink-soft);
		font-size: 12.5px;
		font-weight: 500;
	}
	.feats :global(svg) {
		width: 14px;
		height: 14px;
		color: var(--g-label);
	}

	/* Eighteen cards in three columns light up in turn, left to right, and land
	   on the check: the board behind the card, told in one line. */
	.flow {
		display: flex;
		align-items: center;
		gap: 12px;
		margin-top: 22px;
		color: var(--g-label);
	}
	.notes:not(:empty) + .flow {
		display: none;
	}
	.flow :global(svg) {
		width: 15px;
		height: 15px;
		flex: 0 0 auto;
	}
	.flow-cols {
		flex: 1;
		display: flex;
		gap: 16px;
	}
	.flow-col {
		flex: 1;
		display: flex;
		justify-content: space-between;
	}
	.flow-col i {
		width: 9px;
		height: 9px;
		border-radius: 2px;
		background: rgb(242 244 255 / 0.14);
		animation: lit 3.2s var(--g-ease) calc(var(--i) * 0.1s) infinite;
	}
	.flow-col:nth-child(1) i {
		--lit: var(--mark-1);
	}
	.flow-col:nth-child(2) i {
		--lit: var(--mark-2);
	}
	.flow-col:nth-child(3) i {
		--lit: var(--mark-3);
	}
	.stage[data-state='opening'] .flow-col i {
		animation-duration: 1.4s;
		animation-delay: calc(var(--i) * 0.045s);
	}

	.gate input {
		user-select: text;
		-webkit-user-select: text;
	}

	.notes:not(:empty) {
		display: flex;
		flex-direction: column;
		gap: 8px;
		margin-top: 20px;
	}
	.note {
		display: flex;
		align-items: flex-start;
		gap: 10px;
		padding: 10px 12px;
		border-radius: 8px;
		background: rgb(16 22 63 / 0.45);
		color: var(--g-ink-soft);
		font-size: 13.5px;
		line-height: 1.45;
	}
	.note :global(svg) {
		width: 16px;
		height: 16px;
		flex: 0 0 auto;
		margin-top: 1px;
		color: var(--g-label);
	}
	.note--bad :global(svg) {
		color: var(--g-bad);
	}
	.note b {
		color: var(--g-ink);
		font-weight: 600;
	}

	/* The ways in sit at the sleeve's foot, however short the card's content
	   above them is. */
	.ways {
		display: flex;
		flex-direction: column;
		gap: 10px;
		margin-top: auto;
		padding-top: 30px;
	}

	/* The one way in: a light slab of a button, the arrow pointing out. */
	.go {
		position: relative;
		height: 56px;
		/* Centred, with equal room either side so the arrow pinned at the
		   right never pulls the label off centre. */
		padding: 0 52px;
		justify-content: center;
		border: 0;
		border-radius: 8px;
		background: var(--g-ink);
		color: var(--g-ground);
		font: 700 15.5px/1 var(--font-ui);
		text-decoration: none;
		display: flex;
		align-items: center;
		gap: 10px;
		cursor: pointer;
		transition:
			background 0.2s ease,
			transform 0.1s ease,
			opacity 0.2s ease;
	}
	.go:hover:not(:disabled) {
		background: #fff;
	}
	.go:active:not(:disabled) {
		transform: translateY(1px);
	}
	.go:focus-visible {
		outline: 3px solid var(--mark-1);
		outline-offset: 3px;
	}
	.go:disabled {
		cursor: default;
		background: rgb(242 244 255 / 0.14);
		color: var(--g-muted);
	}
	.go--quiet {
		height: 48px;
		background: rgb(242 244 255 / 0.08);
		color: var(--g-ink);
		box-shadow: inset 0 0 0 1px rgb(242 244 255 / 0.2);
		font-size: 14.5px;
		font-weight: 600;
	}
	.go--quiet:hover:not(:disabled) {
		background: rgb(242 244 255 / 0.14);
	}
	.where {
		font: 500 12px/1 var(--font-ui);
		opacity: 0.7;
	}
	.go-mark {
		display: block;
		width: 24px;
		height: 22px;
		flex-shrink: 0;
	}
	.go-arrow {
		position: absolute;
		right: 18px;
		top: 50%;
		width: 18px;
		height: 18px;
		margin-top: -9px;
		fill: none;
		stroke: currentColor;
		stroke-width: 2;
		stroke-linecap: round;
		stroke-linejoin: round;
		transition: transform 0.2s ease;
	}
	.go:hover:not(:disabled) .go-arrow {
		transform: translate(2px, -2px);
	}

	.divider {
		display: flex;
		align-items: center;
		gap: 12px;
		margin: 6px 0;
		color: var(--g-muted);
		font-size: 12px;
	}
	.divider::before,
	.divider::after {
		content: '';
		height: 1px;
		flex: 1;
		background: rgb(242 244 255 / 0.14);
	}

	.form {
		display: flex;
		flex-direction: column;
		gap: 14px;
	}
	.field {
		display: flex;
		flex-direction: column;
		gap: 6px;
	}
	.field label {
		font-size: 13px;
		font-weight: 500;
		color: var(--g-label);
	}
	.field .input {
		height: 42px;
		background: rgb(16 22 63 / 0.4);
		border-color: rgb(242 244 255 / 0.16);
		color: var(--g-ink);
	}
	.field .input:hover {
		border-color: rgb(242 244 255 / 0.28);
	}
	.field .input::placeholder {
		color: var(--g-muted);
	}
	.hint {
		font-size: 12px;
		color: var(--g-muted);
	}
	.form .go {
		margin-top: 6px;
	}

	.help {
		position: relative;
		z-index: 1;
		margin: 0;
		max-width: 460px;
		text-align: center;
		font-size: 13.5px;
		line-height: 1.55;
		color: var(--g-muted);
		text-wrap: balance;
	}

	/* ===== Motion ===== */
	@keyframes rise {
		from {
			opacity: 0;
			transform: translateY(18px);
		}
	}
	@keyframes slide {
		from {
			transform: translateX(-220px) scale(0.94);
			opacity: 0;
		}
	}
	@keyframes slide-up {
		from {
			transform: translateY(140px) scale(0.94);
			opacity: 0;
		}
	}
	/* Middle column to last: lift, carry, set down, then the next one
	   appears where the first started. */
	@keyframes travel {
		0% {
			opacity: 0;
			transform: none;
		}
		10%,
		22% {
			opacity: 1;
			transform: none;
		}
		30% {
			opacity: 1;
			transform: translateY(-6px) scale(1.04) rotate(-2deg);
		}
		62% {
			opacity: 1;
			transform: translate(calc(100% + 26px), -6px) scale(1.04) rotate(-2deg);
		}
		72%,
		88% {
			opacity: 1;
			transform: translate(calc(100% + 26px), 0);
		}
		100% {
			opacity: 0;
			transform: translate(calc(100% + 26px), 0);
		}
	}
	@keyframes lit {
		0%,
		70%,
		100% {
			background: rgb(242 244 255 / 0.14);
		}
		18%,
		50% {
			background: var(--lit);
		}
	}
	@keyframes blink {
		50% {
			opacity: 0.25;
		}
	}

	/* Pulling the board out a little further is a pointer nicety only. */
	@media (hover: hover) and (min-width: 861px) {
		.deck:hover .slot {
			translate: 16px 0;
		}
	}

	/* ===== Phones and narrow windows =====
	   The board rises above the card instead of sliding out beside it. */
	@media (max-width: 860px) {
		.stage {
			padding: 40px 20px 32px;
			gap: 26px;
		}
		.deck {
			width: 100%;
			max-width: 380px;
			padding: 150px 0 0;
		}
		.slot {
			left: 50%;
			top: 0;
			width: 280px;
			height: 280px;
			margin-left: -140px;
			animation-name: slide-up;
		}
		.slab {
			padding: 14px;
			border-radius: 18px;
		}
		.slab-hd {
			flex-direction: row;
			height: 22px;
			margin-bottom: 10px;
		}
		.slab-mark {
			width: 20px;
			height: 20px;
		}
		.cols {
			gap: 7px;
		}
		.lane,
		.tile {
			padding: 6px;
		}
		.tile--moving {
			display: none;
		}
		.sleeve {
			width: 100%;
			min-height: 0;
			padding: 26px 22px 22px;
		}
		.cap {
			font-size: 10.5px;
			letter-spacing: 0.14em;
		}
		.cap--foot {
			padding-top: 20px;
			font-size: 9.5px;
		}
		.title {
			margin-top: 26px;
		}
		.tagline {
			font-size: 14px;
		}
		.ways {
			padding-top: 24px;
		}
		.go {
			height: 54px;
			padding: 0 16px;
			white-space: nowrap;
		}
		.go-arrow {
			display: none;
		}
		.help {
			font-size: 12.5px;
		}
	}

	/* Decorative motion is opt-out; every part's still state is its finished
	   one: the board out, the card set down. */
	@media (prefers-reduced-motion: reduce) {
		.slot,
		.sleeve,
		.tile--moving,
		.status i,
		.flow-col i {
			animation: none !important;
		}
		.slot,
		.go,
		.go-arrow {
			transition: none;
		}
	}
</style>
