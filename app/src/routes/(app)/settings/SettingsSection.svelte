<script lang="ts">
	import type { Snippet } from 'svelte';

	/** A group of settings: what it is on the left, the settings on the right. */
	let {
		id,
		title,
		about,
		phoneOnly = false,
		action,
		children
	}: {
		id: string;
		title: string;
		about?: string;
		phoneOnly?: boolean;
		action?: Snippet;
		children: Snippet;
	} = $props();
</script>

<section {id} class:phone-only={phoneOnly}>
	<div class="about">
		<h2>{title}</h2>
		{#if about}<p>{about}</p>{/if}
		{@render action?.()}
	</div>
	<div class="content">{@render children()}</div>
</section>

<style>
	section {
		display: grid;
		grid-template-columns: 280px minmax(0, 1fr);
		gap: var(--space-8);
		padding-block: 26px;
		border-top: 1px solid var(--line);
		scroll-margin-top: calc(var(--topbar-h) + var(--page-hd-h));
	}
	h2 {
		font: 600 var(--text-md) / 1.3 var(--font-ui);
	}
	p {
		margin-block: 4px 12px;
		font-size: var(--text-sm);
		line-height: 1.5;
		color: var(--ink-2);
		text-wrap: pretty;
	}

	@media (min-width: 801px) {
		.phone-only {
			display: none;
		}
		.phone-only + :global(section),
		section:first-of-type {
			padding-top: 0;
			border-top: none;
		}
	}
	@media (max-width: 1000px) {
		section {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--space-3);
		}
	}
	@media (max-width: 800px) {
		section:first-of-type {
			padding-top: 0;
			border-top: none;
		}
	}
</style>
