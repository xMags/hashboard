<script lang="ts">
	import { api, ApiError } from '$lib/api';
	import Icon from '$lib/components/Icon.svelte';
	import { routes } from '$lib/routes';
	import { untrack } from 'svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	// Open on the form that can actually get you in. Read once — the user owns
	// it after that. Two register-first cases: a fresh instance (bootstrap),
	// and an OIDC-provisioned instance that opened registration while no local
	// account exists yet — there, a sign-in form is a dead end and the switch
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
	const canSubmit = $derived(username.trim().length > 0 && password.length > 0 && !busy);
</script>

<svelte:head><title>Sign in · hashboard</title></svelte:head>

<div class="signin">
	<div class="stack">
		<!-- The mark slides out from behind the card on arrival. Decorative:
		     the heading below names the page. -->
		<a class="tile" href={routes.landing()} aria-label="hashboard home">
			<svg viewBox="0 0 24 24" aria-hidden="true">
				<defs>
					<linearGradient id="signin-grad" x1="0" y1="0" x2="1" y2="1">
						<stop offset="0" style="stop-color: var(--mark-1)" />
						<stop offset=".35" style="stop-color: var(--mark-2)" />
						<stop offset=".7" style="stop-color: var(--mark-3)" />
						<stop offset="1" style="stop-color: var(--mark-5)" />
					</linearGradient>
				</defs>
				<path d="M9 3 7 21M17 3l-2 18M4 8.5h16.5M3.5 15.5H20" stroke="url(#signin-grad)" />
			</svg>
		</a>

		<div class="authcard">
			<h1>{mode === 'register' ? 'Create your account' : 'Sign in to hashboard'}</h1>
			{#if data.local.bootstrap}
				<!-- Inside the card, above the form, rather than as a footnote
				     underneath it: on a fresh instance this is the single most
				     important thing on the screen, and at a laptop's viewport
				     height a footnote below the card starts out below the fold —
				     so the one person who needs it never sees it. -->
				<div class="alert alert--info">
					<Icon name="info" />
					<div>
						<strong>This instance has no users yet</strong>
						<span>The first account created here becomes its administrator.</span>
					</div>
				</div>
			{/if}

			{#if data.expired}
				<!-- Session expiry is not a failure. It is neutral information, so
				     it is NOT magenta — the interface going pink has to keep
				     meaning that something broke or something is gone. -->
				<div class="alert alert--info">
					<Icon name="info" />
					<div>
						<strong>Your session expired</strong>
						<span>
							Sessions last 30 days and extend as you use them. Sign in to pick up where you left
							off.
						</span>
					</div>
				</div>
			{/if}

			{#if data.reset}
				<!-- Not a failure either: the sign-out was the point. -->
				<div class="alert alert--info">
					<Icon name="info" />
					<div>
						<strong>Your password was changed</strong>
						<span>
							Changing it signed out every session, including this one. Sign in again with the new
							password.
						</span>
					</div>
				</div>
			{/if}

			{#if data.failed}
				<!-- A failed sign-in IS a failure, so this one gets the alert hue. -->
				<div class="alert alert--danger">
					<Icon name="warn" />
					<div>
						<strong>Sign-in didn't complete</strong>
						<span>
							The provider declined, or the request expired. Nothing was signed in, so it is safe to
							try again.
						</span>
					</div>
				</div>
			{/if}

			{#if data.addonFailure}
				<div class="alert alert--danger">
					<Icon name="warn" />
					<div>
						<strong>{data.addonFailure.title}</strong>
						<span>{data.addonFailure.detail}</span>
					</div>
				</div>
			{/if}

			{#if failure}
				<div class="alert alert--danger">
					<Icon name="warn" />
					<div>
						<strong>{mode === 'signin' ? 'Could not sign in' : 'Could not register'}</strong><span
							>{failure}</span
						>
					</div>
				</div>
			{/if}

			{#if data.addon}
				<!-- The add-on takes the accent when it is offered: one accent fill
				     marks the path this instance prefers. -->
				<a class="btn btn--primary" href={addonHref} rel="external">{data.addon.label}</a>
			{/if}

			{#if data.oidc}
				<!-- The delegated path holds the screen's one accent fill: that is
				     the recommendation, encoded in the design rather than written
				     in a doc. -->
				<div class="idp">
					<a class="btn" class:btn--primary={data.addon === null} href={oidcHref} rel="external">
						Continue with single sign-on
					</a>
					{#if data.oidc.issuerHost}<span class="where">{data.oidc.issuerHost}</span>{/if}
				</div>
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
								placeholder="Your name"
							/>
							<span class="hint">Optional. Defaults to your username.</span>
						</div>
					{/if}

					<div class="field">
						<div class="labelrow">
							<label for="pw">Password</label>
						</div>
						<input
							class="input"
							id="pw"
							type="password"
							bind:value={password}
							autocomplete={mode === 'signin' ? 'current-password' : 'new-password'}
							required
						/>
						{#if mode === 'register'}
							<span class="hint">At least 8 characters.</span>
						{/if}
					</div>

					{#if mode === 'register' && data.local.inviteRequired}
						<div class="field">
							<label for="invite">Invite code</label>
							<input class="input" id="invite" bind:value={inviteCode} required />
							<span class="hint">This instance is invite-only.</span>
						</div>
					{/if}

					<!-- Primary only when it is the only way in. When a delegated
					     button is offered, that one holds the accent: two accent
					     fills would recommend neither. -->
					<button class="btn" class:btn--primary={!delegated} type="submit" disabled={!canSubmit}>
						{mode === 'signin' ? 'Sign in' : 'Create account'}
					</button>
				</form>

				{#if data.local.registrationOpen && data.local.loginAvailable}
					<button
						class="btn btn--ghost btn--sm switch"
						onclick={() => {
							mode = mode === 'signin' ? 'register' : 'signin';
							failure = null;
						}}
					>
						{mode === 'signin' ? 'Create an account instead' : 'I already have an account'}
					</button>
				{/if}
			{/if}

			{#if !delegated && !data.local.loginAvailable && !data.local.registrationOpen}
				<div class="alert alert--danger">
					<Icon name="warn" />
					<div>
						<strong>No sign-in method is configured</strong>
						<span>
							Set <code>OIDC_ISSUER</code>,
							<code>OIDC_CLIENT_ID</code> and <code>OIDC_CLIENT_SECRET</code>, or enable local
							registration.
						</span>
					</div>
				</div>
			{/if}
		</div>

		{#if delegated && !data.local.bootstrap}
			<p class="footnote">New here? Your account is created the first time you sign in.</p>
		{/if}
	</div>
</div>

<style>
	.signin {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: var(--space-16) var(--space-4) var(--space-8);
		background:
			radial-gradient(ellipse 900px 600px at 50% 38%, var(--accent-wash), transparent 70%),
			var(--ground);
	}
	.stack {
		position: relative;
		width: 100%;
		max-width: 380px;
	}

	/* The mark's tile sits behind the card and rises out from under its top
	   edge, tilted. It stays dark in both themes: the gradient is drawn for a
	   dark ground. */
	.tile {
		position: absolute;
		left: 50%;
		top: 0;
		width: 112px;
		height: 112px;
		border-radius: 26px;
		background: #000223;
		border: 1px solid rgb(255 255 255 / 0.08);
		display: grid;
		justify-items: center;
		align-items: start;
		padding-top: 14px;
		box-shadow: 0 24px 60px rgb(61 107 250 / 0.25);
		transform: translate(-50%, -74px) rotate(-8deg);
		animation: rise 0.9s cubic-bezier(0.16, 1, 0.3, 1) 0.15s both;
	}
	.tile svg {
		width: 52px;
		height: 52px;
		fill: none;
		stroke-width: 2.4;
		stroke-linecap: round;
	}
	@keyframes rise {
		from {
			transform: translate(-50%, 30px) rotate(0deg);
			opacity: 0;
		}
	}
	@media (prefers-reduced-motion: reduce) {
		.tile {
			animation: none;
		}
	}

	.authcard {
		position: relative;
		z-index: 1;
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: 18px;
		box-shadow: var(--shadow-float);
		padding: var(--space-8) var(--space-6) var(--space-6);
	}
	.authcard h1 {
		margin: 0 0 var(--space-2);
		text-align: center;
		font: 600 var(--text-xl) / 1.2 var(--font-ui);
		letter-spacing: -0.015em;
	}
	.authcard > :global(* + *) {
		margin-top: var(--space-4);
	}
	.authcard :global(.btn) {
		width: 100%;
		height: 40px;
		font-size: var(--text-base);
	}
	.authcard :global(.input) {
		height: 38px;
	}

	.idp {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.idp .where {
		font-size: var(--text-xs);
		color: var(--ink-3);
		text-align: center;
	}

	.divider {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		color: var(--ink-3);
		font-size: var(--text-xs);
	}
	.divider::before,
	.divider::after {
		content: '';
		height: 1px;
		background: var(--line);
		flex: 1;
	}

	.form {
		display: flex;
		flex-direction: column;
		gap: var(--space-4);
	}

	.footnote {
		margin-top: var(--space-5);
		color: var(--ink-3);
		font-size: var(--text-sm);
		text-align: center;
		text-wrap: pretty;
	}
</style>
