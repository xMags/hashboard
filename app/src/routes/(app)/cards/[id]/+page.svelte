<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { stickyFit } from '$lib/actions/sticky-fit';
	import { api, attempt } from '$lib/api';
	import CardBody from '$lib/components/CardBody.svelte';
	import CardMeta from '$lib/components/CardMeta.svelte';
	import { fitText } from '$lib/fit-text';
	import Icon from '$lib/components/Icon.svelte';
	import PlaceCardDialog from '$lib/components/PlaceCardDialog.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let placeOpen = $state(false);

	// Writable derived: the input owns it while you type, and it re-seeds from
	// the server whenever the title changes there; a rename from another
	// surface, or ours coming back confirmed.
	let title = $derived(data.card.title);

	async function renameCard() {
		if (!data.canWrite) return;
		const next = title.trim();
		if (!next || next === data.card.title) {
			title = data.card.title;
			return;
		}
		const ok = await attempt(
			() => api.patch(`/cards/${data.card.id}`, { title: next }),
			'Could not rename the card'
		);
		if (ok) await invalidateAll();
		else title = data.card.title;
	}
</script>

<svelte:head><title>{data.card.title} · hashboard</title></svelte:head>

<div class="cardwrap">
	<div class="cardmain">
		<nav class="crumbs" aria-label="Breadcrumb">
			<!-- Where the card lives; its own title is the heading below, so the
			     trail stops before it. -->
			{#each data.crumbs.slice(0, -1) as crumb, n (n)}
				{#if n > 0}<span class="sep" aria-hidden="true">/</span>{/if}
				{#if crumb.href}<a href={crumb.href}>{crumb.label}</a>{:else}<span>{crumb.label}</span>{/if}
			{/each}
		</nav>
		<div class="cardhd">
			<h1>
				<!-- The heading needs text of its own: an input alone leaves it
				     without an accessible name. -->
				<span class="sr-only">{data.card.title}</span>
				<input
					class="inline-edit"
					use:fitText={title}
					bind:value={title}
					readonly={!data.canWrite}
					onblur={renameCard}
					onkeydown={(e) => e.key === 'Enter' && e.currentTarget.blur()}
					aria-label="Card title"
				/>
			</h1>
		</div>

		{#if !data.card.boardId && data.me && data.rail}
			<!-- A loose card announces itself here, where you would otherwise look
			     for its column. Placement is an action, not a settings screen,
			     and a signed-in one: anonymous visitors have no boards to offer. -->
			<div class="alert alert--info loose" style="margin-bottom:var(--space-6)">
				<Icon name="inbox" />
				<div style="flex:1 1 14rem">
					<strong>This card is not on a board</strong>
					<span>It lives at its own address and in your inbox until you place it.</span>
				</div>
				<button class="btn btn--sm" onclick={() => (placeOpen = true)}>
					<Icon name="board" /> Place on a board
				</button>
			</div>
			<PlaceCardDialog cardId={data.card.id} boards={data.rail.boards} bind:open={placeOpen} />
		{/if}

		<CardBody
			cardId={data.card.id}
			doc={data.doc}
			attachments={data.attachments}
			comments={data.comments}
			feed={data.feed}
			feedHasMore={data.feedHasMore}
			feedLimit={data.feedLimit}
			principals={data.principals}
			me={data.me}
			editable={data.canWrite}
		/>
	</div>

	<aside class="cardside" use:stickyFit>
		<CardMeta
			card={data.card}
			labels={data.labels}
			principals={data.principals}
			me={data.me}
			canWrite={data.canWrite}
			canAdminister={data.canAdminister}
			linkedDocs={data.linkedDocs}
			linkableDocs={data.linkableDocs}
		/>
	</aside>
</div>

<style>
	/* On a phone the explanation keeps a readable width and the button drops
	   under it, lined up with the text rather than the icon. */
	.loose {
		flex-wrap: wrap;
	}
	@media (max-width: 560px) {
		.loose .btn {
			margin-left: calc(17px + var(--space-3));
		}
	}

	/* Lifted from the card mockup's own <style> block; this is the deep-link
	   layout, which the overlay deliberately does not share. Same recipe as
	   the document page: the grid spans the window with the meta rail pinned
	   right, and the content column centres itself at the doc editor's
	   reading measure: a card's description IS a document, so its deep link
	   should sit on the page the way a document does. */
	.cardwrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 300px;
		gap: var(--space-10);
		max-width: 1180px;
		margin: 0 auto;
		padding: var(--space-6) var(--space-8) var(--space-16);
		align-items: start;
	}
	.cardmain {
		min-width: 0;
		width: 100%;
		max-width: 760px;
	}
	.cardhd {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		margin-bottom: var(--space-2);
	}
	.crumbs {
		margin-bottom: var(--space-3);
	}
	.cardhd h1 {
		font: 600 var(--text-2xl) / 1.2 var(--font-display);
		letter-spacing: -0.02em;
		text-wrap: balance;
		flex: 1;
		min-width: 0;
	}
	.cardside {
		position: sticky;
		/* Exactly the natural resting offset (topbar + cardwrap padding): a
		   sticky top ABOVE where the element already sits makes it slide up a
		   few pixels before pinning, a jiggle, not a feature. Matching the
		   offsets pins it from scroll zero, so it never moves at all. When the
		   rail is taller than the viewport (1080p), use:stickyFit lowers the
		   pin just enough that the bottom stays reachable. */
		top: calc(var(--topbar-h) + var(--space-8));
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	@media (max-width: 900px) {
		/* One column: the details belong right under the title, before the
		   description and the conversation. Unwrapping the main column lets
		   its children and the aside share one ordered flow. */
		.cardwrap {
			display: flex;
			flex-direction: column;
			align-items: stretch;
			gap: 0;
			padding: var(--space-5) var(--space-5) var(--space-12);
		}
		/* The aside unwraps too, so its archive actions can go last. */
		.cardside {
			display: contents;
		}
		.cardside > :global(*) {
			order: 1;
		}
		.cardside > :global(.created) {
			margin-bottom: var(--space-6);
		}
		.cardside > :global(.actions) {
			order: 3;
			margin-top: var(--space-10);
		}
		.cardmain {
			display: contents;
		}
		.cardmain > :global(*) {
			order: 2;
		}
		.cardmain > .crumbs,
		.cardmain > .cardhd {
			order: 0;
		}
		.cardmain > .cardhd {
			margin-bottom: var(--space-5);
		}
	}
</style>
