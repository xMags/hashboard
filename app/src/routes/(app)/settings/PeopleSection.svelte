<script lang="ts">
	import { api } from '$lib/api';
	import { change } from '$lib/change';
	import ConfirmDialog from '$lib/components/ConfirmDialog.svelte';
	import Dialog from '$lib/components/Dialog.svelte';
	import Principal from '$lib/components/Principal.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import type { PageData } from './$types';

	type Person = NonNullable<PageData['people']>[number];

	let { people, meId }: { people: Person[]; meId: string | undefined } = $props();

	const ROLE_NAMES = { super: 'Owner', admin: 'Admin', user: 'User' };
	const MIN_PASSWORD_LENGTH = 8;

	let resetting = $state<Person | null>(null);
	let resetOpen = $state(false);
	let roleOpen = $state(false);
	let changingRole = $state<Person | null>(null);
	let newPassword = $state('');
	let busy = $state(false);

	const isMe = (person: Person | null) => person?.id === meId;

	/** The owner's password is the owner's alone to change. */
	const canReset = (person: Person) =>
		person.hasPassword && (person.role !== 'super' || isMe(person));

	function describe(person: Person): string {
		const methods = person.signsInWith.join(' and ');
		return [
			...(person.login ? [person.login] : []),
			methods ? `Signs in with ${methods}` : "Can't sign in",
			...(person.agents.length ? [`Agents: ${person.agents.join(', ')}`] : [])
		].join(' · ');
	}

	async function run(action: () => Promise<unknown>, whenItFails: string) {
		if (busy) return false;
		busy = true;
		const ok = await change(action, whenItFails);
		busy = false;
		return ok;
	}

	function askToChangeRole(person: Person) {
		changingRole = person;
		roleOpen = true;
	}

	function changeRole() {
		const person = changingRole;
		if (!person) return;
		const role = person.role === 'admin' ? 'user' : 'admin';
		run(() => api.patch(`/admin/users/${person.id}`, { role }), 'Could not change the role');
	}

	async function resetPassword() {
		const person = resetting;
		if (!person || newPassword.length < MIN_PASSWORD_LENGTH) return;
		const ok = await run(
			() => api.post(`/admin/users/${person.id}/reset-password`, { newPassword }),
			'Could not reset the password'
		);
		if (!ok) return;
		resetOpen = false;
		newPassword = '';
		// Resetting your own password signs you out, so go and say why rather
		// than let the next click land on a bare sign-in form.
		if (isMe(person)) location.href = '/auth/login?reset=1';
	}
</script>

<SettingsSection id="people" title="People" about="Everyone who can sign in.">
	<div class="panel">
		<div class="rows">
			{#each people as person (person.id)}
				<div class="row">
					<Principal principal={person} large />
					<span class="info">
						<span class="nm">{person.displayName}</span>
						<span class="sub">{describe(person)}</span>
					</span>
					<div class="acts">
						{#if canReset(person)}
							<button
								class="btn btn--sm btn--ghost"
								disabled={busy}
								onclick={() => {
									resetting = person;
									newPassword = '';
									resetOpen = true;
								}}
							>
								Reset password
							</button>
						{/if}
						{#if person.role !== 'super'}
							<button
								class="btn btn--sm btn--ghost"
								disabled={busy}
								onclick={() => askToChangeRole(person)}
							>
								{person.role === 'admin' ? 'Make user' : 'Make admin'}
							</button>
						{/if}
						<span class="sub">{ROLE_NAMES[person.role]}</span>
					</div>
				</div>
			{/each}
		</div>
	</div>
</SettingsSection>

<ConfirmDialog
	bind:open={roleOpen}
	title={changingRole?.role === 'admin' ? 'Make user' : 'Make admin'}
	onconfirm={changeRole}
>
	{#if changingRole?.role === 'admin'}
		<b>{changingRole.displayName}</b> can no longer manage people, invites and sign-up.
	{:else}
		<b>{changingRole?.displayName}</b> will be able to manage people, invites and sign-up.
	{/if}
	You can change this back.
</ConfirmDialog>

<Dialog bind:open={resetOpen} title="Reset password" onsubmit={resetPassword}>
	<div class="field">
		<label for="new-password">New password for {resetting?.displayName}</label>
		<input
			class="input"
			id="new-password"
			type="password"
			autocomplete="new-password"
			bind:value={newPassword}
			data-autofocus
			placeholder="at least {MIN_PASSWORD_LENGTH} characters"
		/>
		<span class="hint">
			{#if isMe(resetting)}
				This signs you out everywhere, including here. Sign back in with the new password.
			{:else}
				They are signed out everywhere and sign in again with this password.
			{/if}
		</span>
	</div>
	{#snippet footer()}
		<button class="btn btn--sm" onclick={() => (resetOpen = false)}>Cancel</button>
		<button
			class="btn btn--sm btn--primary"
			disabled={newPassword.length < MIN_PASSWORD_LENGTH || busy}
			onclick={resetPassword}
		>
			Reset password
		</button>
	{/snippet}
</Dialog>

<style>
	.info .nm,
	.info .sub {
		display: block;
	}
</style>
