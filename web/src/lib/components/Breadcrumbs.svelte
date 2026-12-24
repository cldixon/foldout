<script lang="ts">
	/** Where a page sits, outermost first. The last item is the page itself when it has no `href`. */
	let { items }: { items: { label: string; href?: string }[] } = $props();
</script>

<nav aria-label="Location">
	<ol>
		{#each items as { label, href }, i (i)}
			<li>
				{#if href}<a {href}>{label}</a>{:else}<span aria-current="page">{label}</span>{/if}
			</li>
		{/each}
	</ol>
</nav>

<style>
	ol {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		margin: 0 0 1rem;
		padding: 0;
		list-style: none;
		font-size: 0.875rem;
	}

	li + li::before {
		content: '/';
		margin-right: 0.5rem;
		color: var(--muted);
	}
</style>
