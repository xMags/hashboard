<script lang="ts">
	import Principal from '$lib/components/Principal.svelte';
	import type { PrincipalView } from '$lib/types';

	/**
	 * Overlapping avatars — assignees on a card, members on a board.
	 *
	 * Capped, because a card assigned to nine principals should still be a card
	 * with a title rather than a row of circles. The overflow count is mono: it
	 * is a machine-generated number.
	 */
	let {
		principals,
		meId = null,
		max = 4
	}: {
		principals: PrincipalView[];
		meId?: string | null;
		max?: number;
	} = $props();

	const shown = $derived(principals.slice(0, max));
	const overflow = $derived(principals.length - shown.length);
</script>

{#if principals.length}
	<span class="prset">
		{#each shown as principal (principal.id)}
			<Principal {principal} me={principal.id === meId} />
		{/each}
		{#if overflow > 0}
			<span class="pr pr--human" title="{overflow} more">+{overflow}</span>
		{/if}
	</span>
{/if}
