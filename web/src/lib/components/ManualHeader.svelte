<script lang="ts">
	import { identifiers, manualName, manualTabs, type ManualTab } from '#lib/manual.ts';
	import type { ManualSummary } from '#lib/types.ts';

	/** The name of a manual and the tabs for its views. `active` is the view that is open, if any. */
	let { manual, active }: { manual: ManualSummary; active?: ManualTab } = $props();
</script>

<header>
	<div class="name">
		<a href={manualTabs(manual)[0].href}>{manualName(manual)}</a>
		<span class="muted">{identifiers(manual)}</span>
	</div>
	<nav aria-label="Manual">
		{#each manualTabs(manual) as { tab, label, href } (tab)}
			<a class="tab" {href} aria-current={tab === active ? 'page' : undefined}>{label}</a>
		{/each}
	</nav>
</header>

<style>
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 0.25rem 2rem;
		margin: -1.5rem calc(-1 * var(--gutter)) 1.5rem;
		padding: 0.75rem var(--gutter) 0;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}

	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.75rem;
		padding-bottom: 0.5rem;
		font-size: 0.875rem;
	}

	.name a {
		font-size: 1.125rem;
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}

	nav {
		display: flex;
		gap: 0.25rem;
	}
</style>
