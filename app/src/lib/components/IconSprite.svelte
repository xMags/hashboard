<script lang="ts">
	import { ICON_LIST } from '$lib/icons';

	// Rendered once, by the root layout. Every <Icon> on the page is a <use>
	// pointing into this sprite, so an icon used forty times on a board costs
	// forty ~30-byte references rather than forty copies of its path data.
	//
	// {@html} is safe here by construction: the markup comes from a module
	// constant, never from a request, a database row or a document.
</script>

<svg width="0" height="0" style="position:absolute" aria-hidden="true" focusable="false">
	<defs>
		{#each ICON_LIST as { name, def } (name)}
			<symbol
				viewBox="0 0 24 24"
				id="i-{name}"
				fill={def.filled ? 'currentColor' : 'none'}
				stroke={def.filled ? 'none' : 'currentColor'}
				stroke-width={def.sw ?? 1.9}
				stroke-linecap="round"
				stroke-linejoin="round"
			>
				<!-- Safe by construction: `def.body` is a module constant in icons.ts.
				     No request, database row or document can reach it. -->
				<!-- eslint-disable-next-line svelte/no-at-html-tags -->
				{@html def.body}
			</symbol>
		{/each}
	</defs>
</svg>
