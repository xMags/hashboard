<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import Menu from '$lib/components/Menu.svelte';
	import ShareOptions from '$lib/components/ShareOptions.svelte';
	import { VISIBILITY_ICON, VISIBILITY_SHORT } from '$lib/visibility';
	import type { Visibility } from '$lib/types';

	/**
	 * The one sharing control, used identically on boards, cards and documents.
	 *
	 * The button names the current mode, so who can see the thing is readable
	 * without opening anything. `ShareOptions` is what it opens.
	 */
	let {
		visibility,
		canAdminister,
		onchange,
		resourcePath,
		note
	}: {
		visibility: Visibility;
		/** Mode changes are creator-household only. */
		canAdminister: boolean;
		onchange: (visibility: Visibility) => void;
		/** Canonical path (`/cards/<id>`). */
		resourcePath: string;
		/** One line on what the mode applies to, e.g. a board's cascade. */
		note?: string;
	} = $props();

	let open = $state(false);
</script>

<Menu bind:open align="right">
	{#snippet trigger({ toggle })}
		<button class="btn btn--sm" onclick={toggle} aria-haspopup="menu" aria-expanded={open}>
			<Icon name={VISIBILITY_ICON[visibility]} />
			{VISIBILITY_SHORT[visibility]} · Share
		</button>
	{/snippet}
	{#snippet children({ close })}
		<ShareOptions {visibility} {canAdminister} {onchange} {resourcePath} {note} {close} />
	{/snippet}
</Menu>
