<script lang="ts">
	import { codeCopy } from '$lib/code-copy';
	import { renderMarkdown } from '$lib/markdown/render';

	/**
	 * Rendered markdown, in the design's `.prose` typography.
	 *
	 * `{@html}` is safe here because `renderMarkdown` runs markdown-it with
	 * `html: false`: raw HTML in a document is escaped at parse time, so the
	 * string arriving here contains no author-supplied markup. That property is
	 * asserted in markdown.spec.ts. If it ever regresses, every card
	 * description in the instance becomes an XSS vector, so the test matters
	 * more than it looks.
	 */
	let { content, compact = false }: { content: string; compact?: boolean } = $props();

	const html = $derived(renderMarkdown(content ?? '').html);
</script>

<div class="prose" class:prose--compact={compact} use:codeCopy>
	<!-- The escaping happens at the PARSER, not here: renderMarkdown runs
	     markdown-it with `html: false`, so raw HTML in a document is escaped into
	     text before it ever reaches this string. Asserted in markdown.spec.ts:
	     that test is what keeps this line safe. -->
	<!-- eslint-disable-next-line svelte/no-at-html-tags -->
	{@html html}
</div>

<style>
	/* Card descriptions sit inside chrome and step back down to the UI size;
	   a standalone document keeps the full reading size. */
	.prose--compact {
		font-size: var(--text-base);
	}
</style>
