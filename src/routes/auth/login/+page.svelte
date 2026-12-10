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

<svelte:head><title>Sign in — hashboard</title></svelte:head>

<div class="signin">
	<div class="stack">
		<!-- The wordmark's other display-scale home. Sign-in has room, so it gets it. -->
		<div class="brand">
			<h1>
				<a href={routes.landing()} aria-label="hashboard"
					><span class="wm-hash" aria-hidden="true">#</span>Board</a
				>
			</h1>
			<p>boards · documents · agents</p>
		</div>

		<div class="authcard">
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
							The callback state didn't match, or the provider declined. This is safe to retry —
							nothing was signed in.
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
				<a class="btn btn--primary" href={addonHref} rel="external">
					<Icon name="shield" /> {data.addon.label}
				</a>
			{/if}

			{#if data.oidc}
				<!-- The delegated path holds the screen's one accent fill: that is
				     the recommendation, encoded in the design rather than written
				     in a doc. -->
				<div class="idp">
					<a class="btn" class:btn--primary={data.addon === null} href={oidcHref} rel="external">
						<Icon name="shield" /> Continue with SSO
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
							placeholder="yourname"
							required
						/>
						{#if mode === 'register'}
							<span class="hint">3–32 characters: lowercase letters, digits, _ or -</span>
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
							<span class="hint">Optional — defaults to your username.</span>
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
							placeholder="••••••••••••"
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

					<!-- Neutral, not primary. The accent above marks the path this
					     instance prefers; two accent fills would say neither. -->
					<button class="btn" type="submit" disabled={!canSubmit}>
						{mode === 'signin' ? 'Sign in' : 'Create account'}
						<Icon name="arrow" />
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
			<p class="footnote">
				No account is created here — the first sign-in provisions one automatically.
			</p>
		{/if}

		<!-- Worth stating on the page itself: this screen is for humans, and the
		     hooks gate deliberately never redirects a machine to it. -->
		<div class="mach">
			<b>Agents don't sign in here.</b> They use bearer tokens against
			<code>/api/v1</code> and <code>/mcp</code>. An unauthenticated API request gets a plain
			<code>401</code>, never a redirect to this page.
			<a class="link" href="/llms.txt" rel="external">How agents authenticate</a>
		</div>
	</div>
</div>

<style>
	/* From the sign-in mockup's own <style> block. `.field` moved into app.css
	   §14, because every dialog in the app needs it too. */
	.signin {
		min-height: 100vh;
		display: grid;
		place-items: center;
		padding: var(--space-8) var(--space-4);
	}
	.stack {
		width: 100%;
		max-width: 396px;
	}

	.brand {
		text-align: center;
		margin-bottom: var(--space-8);
	}
	.brand h1 {
		font: 600 var(--text-2xl) / 1.1 var(--font-display);
		letter-spacing: var(--tracking-display);
	}
	.brand h1 a {
		color: inherit;
		text-decoration: none;
	}
	.brand p {
		color: var(--ink-3);
		font-size: var(--text-sm);
		margin-top: var(--space-2);
	}

	.authcard {
		background: var(--surface);
		border: 1px solid var(--line);
		border-radius: var(--radius-lg);
		box-shadow: var(--elevation);
		padding: var(--space-6);
	}
	.authcard > :global(* + *) {
		margin-top: var(--space-4);
	}
	.authcard :global(.btn) {
		width: 100%;
	}

	/* The delegated button is wide and names its provider — "Sign in with SSO"
	   tells you nothing when the thing you remember is Authentik. */
	.idp {
		display: flex;
		flex-direction: column;
		gap: var(--space-2);
	}
	.idp .where {
		font: 400 var(--text-xs) / 1.5 var(--font-mono);
		color: var(--ink-3);
		text-align: center;
	}

	.divider {
		display: flex;
		align-items: center;
		gap: var(--space-3);
		color: var(--ink-3);
		font: 500 var(--text-2xs) / 1 var(--font-ui);
		letter-spacing: var(--tracking-label);
		text-transform: uppercase;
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
	.switch {
		width: 100%;
	}

	.footnote {
		margin-top: var(--space-6);
		color: var(--ink-3);
		font-size: var(--text-sm);
		line-height: var(--leading-ui);
		text-align: center;
		text-wrap: pretty;
	}

	.mach {
		margin-top: var(--space-4);
		padding: var(--space-3);
		border: 1px dashed var(--line);
		border-radius: var(--radius-md);
		color: var(--ink-3);
		font-size: var(--text-sm);
		line-height: var(--leading-ui);
		text-wrap: pretty;
	}
	.mach b {
		color: var(--ink-2);
		font-weight: 500;
	}
	.mach code {
		font-family: var(--font-mono);
		font-size: var(--text-xs);
	}
</style>
