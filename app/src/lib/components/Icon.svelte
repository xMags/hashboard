<script lang="ts">
	import type { IconName } from '$lib/icons';

	// Size comes from CSS, not from props: app.css already sizes icons per
	// context (.btn svg is 15px, .badge svg is 10px, .alert svg is 17px), and a
	// size prop here would give every call site a way to disagree with the
	// design system. `size` exists only for the handful of one-off cases the
	// mockups themselves wrote inline, such as the rail's private-board lock.
	let {
		name,
		size,
		label
	}: {
		name: IconName;
		/** Only for cases the design sets inline; otherwise let app.css decide. */
		size?: number;
		/** Supply when the icon is the ONLY content of its control. */
		label?: string;
	} = $props();
</script>

<svg
	width={size}
	height={size}
	aria-hidden={label ? undefined : true}
	role={label ? 'img' : undefined}
	aria-label={label}
	focusable="false"
>
	<use href="#i-{name}" />
</svg>
