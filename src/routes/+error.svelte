<script lang="ts">
	import { page } from '$app/state';
	import { routes } from '$lib/routes';

	// The 404 copy is deliberately vague: NotFound is also what an invisible
	// (private) object serves, and the error page must not distinguish them.
	const title = $derived(
		page.status === 404 ? 'Nothing here' : page.status === 403 ? 'Not allowed' : 'Something broke'
	);
	const detail = $derived(
		page.status === 404
			? 'This URL does not point at anything you can see — it may not exist, or it may not be yours to look at.'
			: (page.error?.message ?? 'An unexpected error occurred.')
	);
</script>

<svelte:head><title>{page.status} — hashboard</title></svelte:head>

<div class="errwrap">
	<div class="mark" aria-hidden="true">#</div>
	<div class="code">{page.status}</div>
	<h1>{title}</h1>
	<p>{detail}</p>
	<a class="btn btn--sm" href={routes.overview()}>Back to the overview</a>
</div>

<style>
	.errwrap {
		min-height: 70vh;
		display: flex;
		flex-direction: column;
		align-items: center;
		justify-content: center;
		gap: var(--space-3);
		text-align: center;
		padding: var(--space-8);
	}
	/* Same treatment as .empty .mark: the hash at display scale, dimmed. */
	.errwrap .mark {
		font: 700 64px/1 var(--font-display);
		color: var(--ink-3);
		opacity: 0.6;
		margin-bottom: var(--space-2);
		user-select: none;
	}
	.code {
		font: 500 var(--text-xs) / 1 var(--font-mono);
		color: var(--ink-3);
		letter-spacing: 0.1em;
	}
	.errwrap h1 {
		font: 600 var(--text-2xl) / 1.15 var(--font-display);
		letter-spacing: var(--tracking-display);
	}
	.errwrap p {
		color: var(--ink-2);
		max-width: 46ch;
		text-wrap: pretty;
	}
	.errwrap .btn {
		margin-top: var(--space-3);
	}
</style>
