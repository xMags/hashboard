<script lang="ts">
	import type { SaveStateValue } from '$lib/save-state';

	/**
	 * The document toolbar's save indicator.
	 *
	 * A version number and a clock are machine facts, so this is the one string
	 * in that bar set in mono. `conflict` is allowed the alert hue because a
	 * 409 is the one case in this design where something really is at risk —
	 * everywhere else, magenta staying rare is what keeps it meaningful.
	 */
	let { state }: { state: SaveStateValue } = $props();
</script>

<span
	class="savestate"
	class:savestate--saving={state.status === 'saving'}
	class:savestate--conflict={state.status === 'conflict' || state.status === 'error'}
>
	<i></i>
	{#if state.status === 'saving'}
		saving…
	{:else if state.status === 'unsaved'}
		unsaved · v{state.version}
	{:else if state.status === 'conflict'}
		not saved · v{state.version} → v{state.conflictVersion ?? state.version + 1} conflict
	{:else if state.status === 'error'}
		not saved · retrying
	{:else}
		saved · v{state.version}{state.at ? ` · ${state.at}` : ''}
	{/if}
</span>
