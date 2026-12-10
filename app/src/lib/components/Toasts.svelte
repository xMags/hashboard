<script lang="ts">
	import Icon from '$lib/components/Icon.svelte';
	import { toasts } from '$lib/toast.svelte';
</script>

{#if toasts.items.length}
	<div class="toasts" role="status" aria-live="polite">
		{#each toasts.items as toast (toast.id)}
			<div class="toast" class:toast--alert={toast.kind === 'alert'}>
				<Icon name={toast.kind === 'alert' ? 'warn' : 'info'} />
				<span>{toast.message}</span>
				<button class="btn btn--sm btn--ghost" onclick={() => toasts.dismiss(toast.id)}>
					<Icon name="x" label="Dismiss" />
				</button>
			</div>
		{/each}
	</div>
{/if}
