<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import TokenList from '$lib/components/TokenList.svelte';
	import AccountSection from './AccountSection.svelte';
	import LabelsSection from './LabelsSection.svelte';
	import PeopleSection from './PeopleSection.svelte';
	import SettingsSection from './SettingsSection.svelte';
	import SignUpSection from './SignUpSection.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let creatingToken = $state(false);
</script>

<svelte:head><title>Settings · hashboard</title></svelte:head>

<div class="page page--fill">
	<div class="page-hd"><h1>Settings</h1></div>

	{#if data.me}<AccountSection me={data.me} username={data.meUsername} />{/if}

	<LabelsSection labels={data.labels} />

	{#if data.me}
		<SettingsSection id="tokens" title="Your tokens" about="For your own scripts and tools.">
			{#snippet action()}
				<button class="btn btn--sm" onclick={() => (creatingToken = true)}>
					<Icon name="plus" /> New token
				</button>
			{/snippet}
			<div class="panel">
				<TokenList
					tokens={data.tokens}
					principalId={data.me.id}
					emptyText="You have no tokens. An agent's tokens are on the Agents page."
					bind:creating={creatingToken}
				/>
			</div>
		</SettingsSection>
	{/if}

	{#if data.people}<PeopleSection people={data.people} meId={data.me?.id} />{/if}
	{#if data.signUp}<SignUpSection signUp={data.signUp} />{/if}
</div>
