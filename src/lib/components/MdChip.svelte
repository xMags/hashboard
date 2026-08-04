<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';

	/**
	 * The `.md` affordance.
	 *
	 * Every board, card and document is one canonical URL that serves markdown
	 * when you append `.md`. That invariant is invisible unless the UI says so,
	 * and this chip is the one place the agent-native contract surfaces for a
	 * human. Mono, because a URL path is a machine-generated value — which is
	 * exactly what mono is rationed for.
	 *
	 * Clicking copies the ABSOLUTE url (that is what is useful in a terminal or
	 * a chat message) while displaying the relative path (that is what is
	 * readable in a toolbar).
	 */
	let { path }: { path: string } = $props();

	let copied = $state(false);
	let timer: ReturnType<typeof setTimeout> | undefined;

	async function copy(event: MouseEvent) {
		// The chip lives inside clickable containers (a card header, a sheet
		// header); copying a URL should never also open something.
		event.stopPropagation();
		event.preventDefault();

		const url = `${location.origin}${path}.md`;
		try {
			await navigator.clipboard.writeText(url);
		} catch {
			// Clipboard access can be denied (insecure origin, or the user said
			// no). Selecting the text is a worse experience than a silent
			// no-op, but claiming success we did not have is worse than both.
			return;
		}
		copied = true;
		clearTimeout(timer);
		timer = setTimeout(() => (copied = false), 1200);
	}
</script>

<button
	class="mdchip"
	class:copied
	onclick={copy}
	title="Copy the markdown URL — {path}.md"
	aria-label="Copy the markdown URL for {path}"
>
	{#if copied}
		<Icon name="check" /><span>copied</span>
	{:else}
		<Icon name="copy" /><span><b>{path}</b>.md</span>
	{/if}
</button>
