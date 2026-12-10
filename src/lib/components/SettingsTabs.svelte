<script lang="ts">
	import { page } from '$app/state';
	import { routes } from '$lib/routes';

	/**
	 * The tab row shared by the settings pages. Each tab is a real page with its
	 * own URL; this only links them together. Admin appears for instance admins
	 * only (the page itself enforces that; hiding the tab just avoids a dead end).
	 */
	const tabs = $derived([
		{ href: routes.labels(), label: 'Labels' },
		{ href: routes.tokens(), label: 'API tokens' },
		...(page.data.isAdmin ? [{ href: routes.admin(), label: 'Admin' }] : [])
	]);
</script>

<nav class="tabs" aria-label="Settings">
	{#each tabs as tab (tab.href)}
		<a href={tab.href} aria-current={page.url.pathname === tab.href ? 'page' : undefined}>
			{tab.label}
		</a>
	{/each}
</nav>
