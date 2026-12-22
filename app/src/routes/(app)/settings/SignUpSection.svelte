<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Icon from '$lib/components/Icon.svelte';
	import OneTimeSecret from '$lib/components/OneTimeSecret.svelte';
	import { isoDate, timeAgo } from '$lib/format';
	import SettingsSection from './SettingsSection.svelte';
	import type { PageData } from './$types';

	type SignUp = NonNullable<PageData['signUp']>;

	let { signUp }: { signUp: SignUp } = $props();

	let busy = $state(false);
	let confirmingRevoke = $state(false);
	let revoking = $state<SignUp['invites'][number] | null>(null);
	/** The new invite code: shown once, because only its hash is stored. */
	let issuedCode = $state<string | null>(null);

	async function run(action: () => Promise<unknown>, whenItFails: string) {
		if (busy) return;
		busy = true;
		await change(action, whenItFails);
		busy = false;
	}

	const set = (patch: { registrationEnabled?: boolean; inviteOnly?: boolean }) =>
		run(() => api.patch('/admin/settings', patch), 'Could not change the setting');

	const createInvite = () =>
		run(async () => {
			issuedCode = (await api.post<{ code: string }>('/admin/invites', {})).code;
		}, 'Could not create the invite');

	function revokeInvite() {
		const id = revoking?.id;
		if (id) run(() => api.delete(`/admin/invites/${id}`), 'Could not revoke the invite');
	}

	function describe(invite: SignUp['invites'][number]): string {
		if (invite.usedAt) return `Used ${timeAgo(invite.usedAt)}`;
		const created = `Created ${timeAgo(invite.createdAt)}`;
		return invite.expiresAt ? `${created} · expires ${isoDate(invite.expiresAt)}` : created;
	}
</script>

{#snippet choice(
	label: string,
	on: boolean,
	names: [string, string],
	choose: (on: boolean) => void
)}
	<div class="seg" role="group" aria-label={label}>
		<button aria-pressed={on} disabled={busy} onclick={() => choose(true)}>{names[0]}</button>
		<button aria-pressed={!on} disabled={busy} onclick={() => choose(false)}>{names[1]}</button>
	</div>
{/snippet}

<SettingsSection
	id="sign-up"
	title="Sign-up"
	about="Who can create an account with a password. An invite code works once."
>
	{#snippet action()}
		<button class="btn btn--sm" disabled={busy} onclick={createInvite}>
			<Icon name="plus" /> New invite
		</button>
	{/snippet}

	<div class="panel">
		{#if issuedCode}
			<OneTimeSecret
				title="Copy this code now"
				value={issuedCode}
				onclose={() => (issuedCode = null)}
			>
				It is shown only once. It goes on the sign-in page, under "Create an account".
			</OneTimeSecret>
		{/if}
		<div class="rows">
			<div class="row">
				<span class="nm">New accounts</span>
				{@render choice('New accounts', signUp.registrationEnabled, ['Open', 'Closed'], (on) =>
					set({ registrationEnabled: on })
				)}
			</div>
			<div class="row">
				<span class="nm">Invite code</span>
				{@render choice('Invite code', signUp.inviteOnly, ['Required', 'Not needed'], (on) =>
					set({ inviteOnly: on })
				)}
			</div>
			{#each signUp.invites as invite (invite.id)}
				<div class="row">
					<Icon name="key" />
					<span class="info">
						<span class="nm">{invite.usedBy ? `Used by ${invite.usedBy}` : 'Unused invite'}</span>
						<span class="sub">{describe(invite)}</span>
					</span>
					{#if !invite.usedBy}
						<button
							class="btn btn--sm btn--danger-ghost"
							disabled={busy}
							onclick={() => {
								revoking = invite;
								confirmingRevoke = true;
							}}
						>
							Revoke
						</button>
					{/if}
				</div>
			{/each}
		</div>
	</div>
</SettingsSection>

<ConfirmDialog bind:open={confirmingRevoke} title="Revoke invite" onconfirm={revokeInvite}>
	The code created {revoking && timeAgo(revoking.createdAt)} stops working immediately. This can't be
	undone, but you can create a new invite.
</ConfirmDialog>

<style>
	.seg {
		margin-left: auto;
	}
	.info .nm,
	.info .sub {
		display: block;
	}
</style>
