<script lang="ts">
	import { labelClass } from '$lib/labels';
	import type { LabelView } from '$lib/types';

	/**
	 * A label: a hue dot beside an `--ink-2` name, never a saturated fill.
	 *
	 * The name carries the meaning, so the hue is only a fast index and is
	 * allowed to be decorative — which is why it is not held to 4.5:1 while
	 * every other colour in the system is.
	 *
	 * `dotOnly` is the compressed form used where a card has no room for names
	 * (the bars across the top of a board card, the leading dot on an inbox
	 * row). Those still carry the label's name as a tooltip.
	 */
	let { label, dotOnly = false }: { label: LabelView; dotOnly?: boolean } = $props();
</script>

{#if dotOnly}
	<span class="label {labelClass(label.color)}" style="border:none;padding:0" title={label.name}>
		<i></i>
	</span>
{:else}
	<span class="label {labelClass(label.color)}"><i></i>{label.name}</span>
{/if}
