<script lang="ts">
	import { page } from '$app/state';
	import { routes } from '$lib/routes';

	// The 404 copy is deliberately vague: NotFound is also what an invisible
	// (private) object serves, and the error page must not distinguish them.
	const title = $derived(
		page.status === 404 ? 'Nothing here' : page.status === 403 ? 'Not allowed' : 'Something broke'
	);
	// Chosen by status, never taken from `page.error.message`: that text is
	// written for logs and agents, and an unexpected error's message can name
	// internals the page has no business showing.
	const detail = $derived(
		page.status === 404
			? 'There is nothing you can see at this address. It may not exist, or it may not be shared with you.'
			: page.status === 403
				? "Your account doesn't have access to this page."
				: page.status >= 500
					? 'Something went wrong on our side. Try again in a moment.'
					: "This page couldn't be opened. Try again in a moment."
	);
</script>

<svelte:head><title>{page.status} · hashboard</title></svelte:head>

<div class="errwrap">
	<div class="mark" aria-hidden="true">#</div>
	<div class="code">{page.status}</div>
	<h1>{title}</h1>
	<p>{detail}</p>
	<a class="btn btn--sm" href={routes.overview()}>Go home</a>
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
		font: 600 64px/1 var(--font-ui);
		color: var(--ink-3);
		opacity: 0.6;
		margin-bottom: var(--space-2);
		user-select: none;
	}
	.code {
		font-size: var(--text-sm);
		color: var(--ink-3);
	}
	.errwrap h1 {
		font: 600 var(--text-2xl) / 1.15 var(--font-ui);
		letter-spacing: -0.02em;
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
