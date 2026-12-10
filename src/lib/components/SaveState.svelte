<script lang="ts">
	import type { SaveStateValue } from '$lib/save-state';

	/**
	 * The one save indicator on a page: a dot and a short word. Version numbers
	 * stay out of it (they live in History, and in the markdown rendition agents
	 * read); the word says what a person needs to know.
	 *
	 * `conflict` and `error` take the alert hue because there something really
	 * is at risk. The dot is never the only signal: the words change with it.
	 */
	let { state }: { state: SaveStateValue } = $props();
</script>

<span
	class="savestate"
	class:savestate--saving={state.status === 'saving'}
	class:savestate--unsaved={state.status === 'unsaved'}
	class:savestate--conflict={state.status === 'conflict' || state.status === 'error'}
	role="status"
>
	<i></i>
	{#if state.status === 'saving'}
		Saving
	{:else if state.status === 'unsaved'}
		Unsaved changes
	{:else if state.status === 'conflict'}
		Not saved: someone else saved a newer version
	{:else if state.status === 'error'}
		Not saved. Retrying…
	{:else}
		Saved
	{/if}
</span>
