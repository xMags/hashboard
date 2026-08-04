<script lang="ts">
	import { dismissable } from '$lib/actions/dismiss';
	import type { Snippet } from 'svelte';

	/**
	 * A popover anchored to its trigger. Used for assignees, labels,
	 * move-to-column and the identity menu.
	 *
	 * Not a `<dialog popover>`: those render in the top layer, outside the
	 * subtree carrying `data-theme`, so a menu would inherit the wrong ground
	 * whenever the theme is set on anything other than `<html>`. Anchored
	 * absolutely inside the app keeps theming a plain inheritance question.
	 */
	let {
		open = $bindable(false),
		align = 'left',
		above = false,
		trigger,
		children
	}: {
		open?: boolean;
		align?: 'left' | 'right';
		above?: boolean;
		trigger: Snippet<[{ toggle: () => void; open: boolean }]>;
		children: Snippet<[{ close: () => void }]>;
	} = $props();

	function toggle() {
		open = !open;
	}
	function close() {
		open = false;
	}
</script>

<span class="anchor">
	{@render trigger({ toggle, open })}
	{#if open}
		<div
			class="menu"
			role="menu"
			tabindex="-1"
			style:left={align === 'left' ? '0' : 'auto'}
			style:right={align === 'right' ? '0' : 'auto'}
			style:top={above ? 'auto' : 'calc(100% + 4px)'}
			style:bottom={above ? 'calc(100% + 4px)' : 'auto'}
			use:dismissable={close}
		>
			{@render children({ close })}
		</div>
	{/if}
</span>

<style>
	.anchor {
		position: relative;
		display: inline-flex;
		align-items: center;
	}
</style>
