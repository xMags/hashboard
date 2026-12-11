<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { api, attempt } from '$lib/api';
	import Dialog from '$lib/components/Dialog.svelte';
	import Icon from '$lib/components/Icon.svelte';

	import SettingsTabs from '$lib/components/SettingsTabs.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import { compactAge, isoDate } from '$lib/format';
	import type { PageProps } from './$types';

	/** The bootstrap admin reads as the instance's owner; the API value stays `super`. */
	const ROLE_NAMES: Record<string, string> = { super: 'Owner', admin: 'Admin', user: 'User' };

	let { data }: PageProps = $props();

	let busy = $state(false);

	/** The raw invite code, shown exactly once; only its hash is stored. */
	let issuedCode = $state<string | null>(null);
	let copied = $state(false);

	let resetTarget = $state<{ id: string; displayName: string } | null>(null);
	let resetOpen = $state(false);
	let newPassword = $state('');

	const humans = $derived(data.users.filter((u) => u.kind === 'human'));
	const agents = $derived(data.users.filter((u) => u.kind === 'agent'));
	const nameOf = (id: string | null) =>
		id ? (data.users.find((u) => u.id === id)?.displayName ?? 'unknown') : null;

	async function run(action: () => Promise<unknown>, failure: string) {
		if (busy) return false;
		busy = true;
		const ok = await attempt(action, failure);
		busy = false;
		if (ok) await invalidateAll();
		return ok;
	}

	const setRole = (id: string, role: 'user' | 'admin') =>
		run(() => api.patch(`/admin/users/${id}`, { role }), 'Could not change the role');

	const patchSettings = (patch: { registrationEnabled?: boolean; inviteOnly?: boolean }) =>
		run(() => api.patch('/admin/settings', patch), 'Could not update the settings');

	async function createInvite() {
		let result: { code: string } | null = null;
		const ok = await run(async () => {
			result = await api.post<{ code: string }>('/admin/invites', {});
		}, 'Could not create the invite');
		if (ok && result) issuedCode = (result as { code: string }).code;
	}

	const revokeInvite = (id: string) =>
		run(() => api.delete(`/admin/invites/${id}`), 'Could not revoke the invite');

	async function copyCode() {
		if (!issuedCode) return;
		try {
			await navigator.clipboard.writeText(issuedCode);
			copied = true;
			setTimeout(() => (copied = false), 1500);
		} catch {
			// Clipboard denied; the value is on screen to select by hand.
		}
	}

	function openReset(user: { id: string; displayName: string }) {
		resetTarget = user;
		newPassword = '';
		resetOpen = true;
	}

	async function resetPassword() {
		if (!resetTarget || newPassword.length < 8) return;
		const ok = await run(
			() => api.post(`/admin/users/${resetTarget!.id}/reset-password`, { newPassword }),
			'Could not reset the password'
		);
		if (!ok) return;
		const wasSelf = resetTarget?.id === data.me?.id;
		resetOpen = false;
		resetTarget = null;
		newPassword = '';
		// Our own reset revoked our own session. Going to the sign-in page
		// deliberately, and saying why: the alternative is the next click
		// bouncing off a 401 into a bare login form that reads like a bug.
		if (wasSelf) location.href = '/auth/login?reset=1';
	}
</script>

<svelte:head><title>Admin · hashboard</title></svelte:head>

<!-- This is a settings UI, so it acts like one: a single centred column of
     sections, read top to bottom. It briefly placed its panels in a two-column
     grid on wide screens and that read as a dashboard, which it is not. -->
<div class="page page--settings">
	<div class="page-hd"><h1>Settings</h1></div>
	<SettingsTabs />

	<!-- users ------------------------------------------------------------ -->
	<section class="sect users">
		<div class="secthd">
			<h2>Users</h2>
			<span class="n">{humans.length}</span>
		</div>
		<div class="panel">
			<div class="rows">
				{#each humans as user (user.id)}
					<div class="row" style="cursor:default">
						<Principal principal={user} me={user.id === data.me?.id} />
						<span class="info">
							<span class="nm" style="display:block">
								{user.displayName}
								{#if user.id === data.me?.id}<span class="sub">(you)</span>{/if}
							</span>
							<span class="sub">
								{user.username ?? user.email ?? 'No username'}
								· {[
									user.hasLocalLogin ? 'password' : null,
									user.hasOidc ? 'OIDC' : null,
									user.hasExternal ? data.externalName : null
								]
									.filter(Boolean)
									.join(' + ') || 'no sign-in method'}
							</span>
						</span>
						<div class="acts">
							<span class="badge">{ROLE_NAMES[user.role]}</span>
							{#if user.role === 'super'}
								<!-- The bootstrap admin is undemotable by design. -->
							{:else if user.role === 'admin'}
								<button
									class="btn btn--sm btn--ghost"
									disabled={busy}
									onclick={() => setRole(user.id, 'user')}
								>
									Make user
								</button>
							{:else}
								<button
									class="btn btn--sm btn--ghost"
									disabled={busy}
									onclick={() => setRole(user.id, 'admin')}
								>
									Make admin
								</button>
							{/if}
							{#if user.hasLocalLogin && (user.role !== 'super' || user.id === data.me?.id)}
								<button
									class="btn btn--sm btn--ghost"
									disabled={busy}
									onclick={() => openReset(user)}
								>
									Reset password
								</button>
							{/if}
						</div>
					</div>
				{/each}
			</div>
		</div>

		{#if agents.length}
			<div class="secthd" style="margin-top:var(--space-4)">
				<h2>Agents</h2>
				<span class="n">{agents.length}</span>
			</div>
			<div class="panel">
				<div class="rows">
					{#each agents as agent (agent.id)}
						<div class="row" style="cursor:default">
							<Principal principal={agent} me={false} />
							<span class="nm" style="flex:1">{agent.displayName}</span>
							<span class="sub">acts as {nameOf(agent.ownerId)}</span>
						</div>
					{/each}
				</div>
			</div>
		{/if}
	</section>

	<!-- invites ------------------------------------------------------- -->
	<section class="sect invites">
		<div class="secthd">
			<h2>Invites</h2>
			<span class="n">{data.invites.length}</span>
			<span class="sp"></span>
			<button class="btn btn--sm btn--primary" disabled={busy} onclick={createInvite}>
				<Icon name="plus" /> New invite
			</button>
		</div>

		{#if issuedCode}
			<div class="alert alert--info" style="margin-bottom:var(--space-4)">
				<Icon name="key" />
				<div style="flex:1;min-width:0">
					<strong>Copy this code now</strong>
					<span>Only a hash is stored, so this is the only time the code is shown.</span>
					<code class="raw">{issuedCode}</code>
				</div>
				<div style="display:flex;gap:var(--space-2);align-items:flex-start">
					<button class="btn btn--sm" onclick={copyCode}>
						<Icon name={copied ? 'check' : 'copy'} />
						{copied ? 'Copied' : 'Copy'}
					</button>
					<button class="btn btn--sm btn--ghost" onclick={() => (issuedCode = null)}>
						<Icon name="x" label="Dismiss" />
					</button>
				</div>
			</div>
		{/if}

		<div class="panel">
			{#if data.invites.length}
				<div class="rows">
					{#each data.invites as invite (invite.id)}
						<div class="row" style="cursor:default">
							<Icon name="key" />
							<span style="min-width:0;flex:1">
								<span class="nm" style="display:block">
									{invite.usedBy ? `used by ${nameOf(invite.usedBy)}` : 'unused'}
								</span>
								<span class="sub">
									created {compactAge(invite.createdAt)}
									{#if invite.expiresAt}· expires {isoDate(invite.expiresAt)}{/if}
									{#if invite.usedAt}· used {compactAge(invite.usedAt)}{/if}
								</span>
							</span>
							{#if !invite.usedBy}
								<button
									class="btn btn--sm btn--ghost"
									disabled={busy}
									onclick={() => revokeInvite(invite.id)}
								>
									Revoke
								</button>
							{/if}
						</div>
					{/each}
				</div>
			{:else}
				<p class="empty-note">
					No invites yet. Codes are single-use; used ones stay as the audit trail.
				</p>
			{/if}
		</div>
		<p class="redeem-note">
			People use a code on the sign-in page under "Create an account", which only appears while
			registration (below) is open.
		</p>
	</section>

	<!-- settings ------------------------------------------------------ -->
	<section class="sect settings">
		<div class="secthd"><h2>Registration</h2></div>
		<div
			class="panel"
			style="padding:var(--space-4);display:flex;flex-direction:column;gap:var(--space-4)"
		>
			<div class="setting">
				<div>
					<div class="nm">Local registration</div>
					<div class="sub">
						Whether new people can create an account with a password. The first account on an empty
						instance can always be created; it becomes the administrator.
					</div>
				</div>
				<div class="seg" style="border-radius:var(--radius-md)">
					<button
						aria-pressed={data.settings.registrationEnabled}
						style="border-radius:var(--radius-sm)"
						onclick={() => patchSettings({ registrationEnabled: true })}
					>
						Open
					</button>
					<button
						aria-pressed={!data.settings.registrationEnabled}
						style="border-radius:var(--radius-sm)"
						onclick={() => patchSettings({ registrationEnabled: false })}
					>
						Closed
					</button>
				</div>
			</div>
			<div class="setting">
				<div>
					<div class="nm">Invite-only</div>
					<div class="sub">When registration is open, still require a single-use invite code.</div>
				</div>
				<div class="seg" style="border-radius:var(--radius-md)">
					<button
						aria-pressed={data.settings.inviteOnly}
						style="border-radius:var(--radius-sm)"
						onclick={() => patchSettings({ inviteOnly: true })}
					>
						Required
					</button>
					<button
						aria-pressed={!data.settings.inviteOnly}
						style="border-radius:var(--radius-sm)"
						onclick={() => patchSettings({ inviteOnly: false })}
					>
						Off
					</button>
				</div>
			</div>
		</div>
	</section>
</div>

<Dialog bind:open={resetOpen} title="Reset password" onsubmit={resetPassword}>
	<div class="field">
		<label for="admin-new-pw">New password for {resetTarget?.displayName}</label>
		<input
			class="input"
			id="admin-new-pw"
			type="password"
			bind:value={newPassword}
			data-autofocus
			placeholder="at least 8 characters"
		/>
		<!-- Resetting your OWN password revokes your own sessions, which signs
		     you out the instant you confirm. That is correct behaviour and a
		     nasty surprise if the screen has just told you it happens to
		     "them", so the copy switches person when the target is you. -->
		{#if resetTarget?.id === data.me?.id}
			<span class="hint">
				This signs out every session, including this one. Sign back in with the new password.
			</span>
		{:else}
			<span class="hint">Their sessions are revoked; they sign in again with this password.</span>
		{/if}
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (resetOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={newPassword.length < 8 || busy}
			onclick={resetPassword}
		>
			Reset password
		</button>
	{/snippet}
</Dialog>

<style>
	/* Section chrome, same recipe as the overview page's scoped styles. */
	.sect {
		margin-top: var(--space-8);
	}
	.users {
		margin-top: 0;
	}
	.secthd {
		display: flex;
		align-items: baseline;
		gap: var(--space-3);
		margin-bottom: var(--space-3);
	}
	.secthd h2 {
		font: 600 var(--text-md) / 1.3 var(--font-ui);
	}
	.secthd .n {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.secthd .sp {
		flex: 1;
	}
	.raw {
		display: block;
		margin-top: var(--space-2);
		font: 400 var(--text-sm) / 1.4 var(--font-mono);
		word-break: break-all;
		user-select: all;
	}
	.empty-note {
		padding: var(--space-4);
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.redeem-note {
		margin-top: var(--space-2);
		font-size: var(--text-sm);
		color: var(--ink-3);
		text-wrap: pretty;
	}
	.setting {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--space-6);
	}
	.setting .nm {
		font-size: var(--text-base);
		font-weight: 500;
	}
	.setting .sub {
		font-size: var(--text-sm);
		color: var(--ink-3);
		max-width: 52ch;
	}
	/* On a phone the explanation gets the full width and the switch sits under it. */
	@media (max-width: 560px) {
		.setting {
			flex-direction: column;
			align-items: flex-start;
			gap: var(--space-3);
		}
	}
</style>
