<script lang="ts">
	import { resolve } from '$app/paths';
	import { identifiers, manualHref, manualName, manualTabs, type ManualTab } from '#lib/manual.ts';
	import type { ManualSummary } from '#lib/types.ts';
	import CopyLink from './CopyLink.svelte';

	/** The name of a manual and the tabs for its views. `active` is the view that is open, if any. */
	let { manual, active }: { manual: ManualSummary; active?: ManualTab } = $props();
</script>

<header>
	<div class="name">
		<a class="up small" href={resolve('/library')}>Library</a>
		<span class="muted" aria-hidden="true">/</span>
		<a class="title" href={manualHref(manual.id)}>{manualName(manual)}</a>
		<span class="muted small ids">{identifiers(manual)}</span>
	</div>
	<div class="bar">
		<nav aria-label="Manual">
			{#each manualTabs(manual) as { tab, label, href } (tab)}
				<a class="tab" {href} aria-current={tab === active ? 'page' : undefined}>{label}</a>
			{/each}
		</nav>
		<CopyLink label="Copy link" />
	</div>
</header>

<style>
	header {
		margin: -1.5rem calc(-1 * var(--gutter)) 1.5rem;
		padding: 0.625rem var(--gutter) 0;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}

	.name {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.5rem;
	}

	.up {
		color: var(--muted);
		text-decoration: none;
	}

	.up:hover {
		color: var(--accent);
	}

	.title {
		font-size: 1.0625rem;
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}

	.ids {
		margin-left: 0.25rem;
	}

	.bar {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 1rem;
	}

	nav {
		display: flex;
		margin-left: -0.75rem;
		overflow-x: auto;
	}

	@media (max-width: 40rem) {
		.ids {
			display: none;
		}
	}
</style>
