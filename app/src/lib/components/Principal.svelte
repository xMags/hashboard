<script lang="ts">
	import { initials } from '$lib/format';
	import type { PrincipalView } from '$lib/types';

	/**
	 * A principal's avatar.
	 *
	 * Humans are circles, agents are rounded squares. The difference is SHAPE
	 * rather than colour because the accent is already committed to
	 * interaction, and a second hue would need a token the brand does not have.
	 *
	 * `me` marks the signed-in principal and is deliberately unstyled; see the
	 * note on `.pr--me` in app.css §5. `identity` is the accented one, and there
	 * is exactly one per screen: the avatar in the topbar.
	 */
	let {
		principal,
		large = false,
		me = false,
		identity = false
	}: {
		/**
		 * Only what an avatar draws. Narrower than `PrincipalView` on purpose:
		 * several callers build a principal inline from a row that has no reason
		 * to know about ownership or deactivation, and demanding the full view
		 * would make every one of them carry fields this component ignores.
		 */
		principal: Pick<PrincipalView, 'kind' | 'displayName'> &
			Partial<Pick<PrincipalView, 'avatarUrl'>>;
		large?: boolean;
		me?: boolean;
		identity?: boolean;
	} = $props();

	const label = $derived(
		principal.kind === 'agent' ? `${principal.displayName} · agent` : principal.displayName
	);
</script>

<span
	class="pr"
	class:pr--human={principal.kind === 'human'}
	class:pr--agent={principal.kind === 'agent'}
	class:pr--me={me}
	class:pr--id={identity}
	class:pr--lg={large}
	title={label}
	aria-label={label}
>
	{#if principal.avatarUrl}
		<!-- Decorative: the span already carries the name for assistive tech. -->
		<img src={principal.avatarUrl} alt="" loading="lazy" decoding="async" />
	{:else}
		{initials(principal.displayName)}
	{/if}
</span>

<style>
	/* The picture fills the avatar's own box and takes its shape (circle for
	   humans, rounded square for agents) from the span's radius. */
	img {
		display: block;
		width: 100%;
		height: 100%;
		object-fit: cover;
		border-radius: inherit;
	}
</style>
