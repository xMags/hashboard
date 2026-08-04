<script lang="ts">
	import { invalidateAll } from '$app/navigation';
	import { stickyFit } from '$lib/actions/sticky-fit';
	import { api, attempt } from '$lib/api';
	import CardBody from '$lib/components/CardBody.svelte';
	import CardMeta from '$lib/components/CardMeta.svelte';
	import { fitText } from '$lib/fit-text';
	import Icon from '$lib/components/Icon.svelte';
	import MdChip from '$lib/components/MdChip.svelte';
	import PlaceCardDialog from '$lib/components/PlaceCardDialog.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let placeOpen = $state(false);

	// Writable derived: the input owns it while you type, and it re-seeds from
	// the server whenever the title changes there — a rename from another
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

<svelte:head><title>{data.card.title} — hashboard</title></svelte:head>

<div class="cardwrap">
	<div class="cardmain">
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
			<!-- No `.sp` spacer here. It is `flex: 1`, and so is the h1, so the two
			     split the free space evenly — which left the title input at half
			     the width it needed and clipped anything past ~12 characters.
			     The h1 growing on its own is what pushes the chip to the right. -->
			<MdChip path="/cards/{data.card.id}" />
		</div>

		{#if !data.card.boardId && data.me && data.rail}
			<!-- A loose card announces itself here, where you would otherwise look
			     for its column. Placement is an action, not a settings screen —
			     and a signed-in one: anonymous visitors have no boards to offer. -->
			<div class="alert alert--info" style="margin-bottom:var(--space-6)">
				<Icon name="inbox" />
				<div style="flex:1">
					<strong>This card is not on a board</strong>
					<span>
						It lives at its own URL and in your inbox.
						<code class="tag-mono">board_id</code>, <code class="tag-mono">column_id</code>
						and <code class="tag-mono">pos</code> are null together.
					</span>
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
	/* Lifted from the card mockup's own <style> block — this is the deep-link
	   layout, which the overlay deliberately does not share. Same recipe as
	   the document page: the grid spans the window with the meta rail pinned
	   right, and the content column centres itself at the doc editor's
	   reading measure — a card's description IS a document, so its deep link
	   should sit on the page the way a document does. */
	.cardwrap {
		display: grid;
		grid-template-columns: minmax(0, 1fr) 260px;
		gap: var(--space-10);
		padding: var(--space-8);
		align-items: start;
	}
	.cardmain {
		min-width: 0;
		width: 100%;
		max-width: 800px;
		margin: 0 auto;
	}
	.cardhd {
		display: flex;
		align-items: flex-start;
		gap: var(--space-3);
		margin-bottom: var(--space-6);
	}
	.cardhd h1 {
		font: 600 var(--text-2xl) / 1.15 var(--font-display);
		letter-spacing: var(--tracking-display);
		text-wrap: balance;
		flex: 1;
		min-width: 0;
	}
	.cardside {
		position: sticky;
		/* Exactly the natural resting offset (topbar + cardwrap padding): a
		   sticky top ABOVE where the element already sits makes it slide up a
		   few pixels before pinning — a jiggle, not a feature. Matching the
		   offsets pins it from scroll zero, so it never moves at all. When the
		   rail is taller than the viewport (1080p), use:stickyFit lowers the
		   pin just enough that the bottom stays reachable. */
		top: calc(var(--topbar-h) + var(--space-8));
		display: flex;
		flex-direction: column;
		gap: var(--space-5);
	}

	@media (max-width: 900px) {
		.cardwrap {
			grid-template-columns: 1fr;
			gap: var(--space-6);
			padding: var(--space-5);
		}
		.cardside {
			position: static;
		}
	}
</style>
