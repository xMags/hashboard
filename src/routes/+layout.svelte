<script lang="ts">
	// The whole design language, in the one order it works in. See index.css.
	import '$lib/styles/index.css';

	import IconSprite from '$lib/components/IconSprite.svelte';
	import Toasts from '$lib/components/Toasts.svelte';

	let { children } = $props();
</script>

<svelte:head>
	<!-- The mark at favicon scale: the gradient hash on a dark tile. Geometry,
	     not text, so it renders identically everywhere. -->
	<link rel="icon" href="/favicon.svg" />
</svelte:head>

<!-- One sprite per document; every <Icon> is a <use> into it. -->
<IconSprite />

{@render children()}

<Toasts />
