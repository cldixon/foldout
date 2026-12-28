<script lang="ts">
	import { manualHref, manualName, manualTabs, type ManualTab } from '#lib/manual.ts';
	import type { ManualSummary } from '#lib/types.ts';
	import CopyLink from './CopyLink.svelte';

	/** The name of a manual and the tabs for its views. `active` is the view that is open, if any. */
	let {
		manual,
		active,
		schedule = false
	}: {
		manual: ManualSummary;
		active?: ManualTab;
		/** Whether the manual has tasks that say how often to do them. */
		schedule?: boolean;
	} = $props();
</script>

<header class="on-chrome">
	<div class="name">
		<p class="ids">
			{#each manual.document.identifiers as { system, value }, i (system)}
				{#if i > 0}<span aria-hidden="true">·</span>{/if}
				<span>{system} {value}</span>
			{/each}
		</p>
		<a class="title" href={manualHref(manual.id)}>{manualName(manual)}</a>
	</div>
	<div class="bar">
		<nav aria-label="Manual">
			{#each manualTabs(manual, { schedule }) as { tab, label, href } (tab)}
				<a class="tab" {href} aria-current={tab === active ? 'page' : undefined}>{label}</a>
			{/each}
		</nav>
		<CopyLink class="copy" label="Copy link" />
	</div>
</header>

<style>
	/* The plate under the site's bar: what this manual is, and its views. */
	header {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: 0 var(--fo-space-8);
		margin: calc(-1 * var(--fo-space-6)) calc(-1 * var(--gutter)) var(--fo-space-5);
		padding: var(--fo-space-3) var(--gutter) 0;
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.name {
		min-width: 0;
		padding-bottom: var(--fo-space-2);
	}

	.ids {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-2);
		margin: 0 0 0.125rem;
		color: var(--fo-color-muted);
		font: var(--fo-font-size-label) / var(--fo-line-height-body) var(--fo-font-mono);
	}

	.title {
		font-size: var(--fo-font-size-lg);
		font-weight: var(--fo-font-weight-semibold);
		line-height: var(--fo-line-height-snug);
		text-decoration: none;
	}

	.bar {
		display: flex;
		align-items: baseline;
		gap: var(--fo-space-12);
		min-width: 0;
		font-size: var(--fo-font-size-md);
	}

	nav {
		display: flex;
		gap: var(--fo-space-6);
		overflow-x: auto;
	}

	/* The line of the open tab lies on the line of the plate. */
	.tab {
		padding: var(--fo-space-2) 0 0.625rem;
		border-bottom: var(--fo-border-width-strong) solid transparent;
		color: var(--fo-color-muted);
		text-decoration: none;
		white-space: nowrap;
	}

	.tab:hover {
		color: var(--fo-color-ink);
	}

	.tab[aria-current] {
		border-color: var(--fo-color-highlight);
		color: var(--fo-color-ink);
		font-weight: var(--fo-font-weight-semibold);
	}

	.bar :global(.copy) {
		padding: 0;
		border: 0;
		background: none;
		color: var(--fo-color-muted);
		font: inherit;
		white-space: nowrap;
		cursor: pointer;
	}

	.bar :global(.copy:hover) {
		color: var(--fo-color-ink);
	}

	@media (max-width: 40rem) {
		.bar {
			justify-content: space-between;
			gap: var(--fo-space-4);
			width: 100%;
		}

		nav {
			gap: var(--fo-space-5);
		}
	}
</style>
