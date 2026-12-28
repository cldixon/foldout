<script lang="ts">
	import '@foldout/design-system/tokens.css';
	import '@fontsource/inter/400.css';
	import '@fontsource/inter/500.css';
	import '@fontsource/inter/600.css';
	import '@fontsource/ibm-plex-mono/400.css';
	import '@fontsource/ibm-plex-mono/500.css';
	import '../app.css';
	import { onMount } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import JobToast from '#lib/components/JobToast.svelte';
	import SourceDrawer from '#lib/components/SourceDrawer.svelte';
	import ThemeToggle from '#lib/components/ThemeToggle.svelte';
	import { repeatEarlyTap } from '#lib/early.ts';
	import { currentJob, loadJobs } from '#lib/state/jobs.svelte.ts';
	import { openPalette, ui } from '#lib/state/ui.svelte.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	const at = $derived(page.route.id ?? '');
	const places = $derived([
		{ label: 'Home', href: resolve('/'), here: at === '/' },
		{
			label: 'Library',
			href: resolve('/library'),
			here: at.startsWith('/library') || at.startsWith('/manuals') || at.startsWith('/blocks')
		},
		{
			label: 'Jobs',
			href: resolve('/jobs'),
			here: at.startsWith('/jobs'),
			/** The parts in the current job, which is known once the page is in the browser. */
			count: currentJob()?.parts.length
		},
		{ label: 'Agents', href: resolve('/agents'), here: at.startsWith('/agents') }
	]);

	$effect(loadJobs);
	onMount(repeatEarlyTap);

	let mac = $state(false);
	$effect(() => {
		mac = /Mac|iPhone|iPad/.test(navigator.platform);
	});

	// A panel that is open belongs to the page it was opened on.
	$effect(() => {
		void page.url.pathname;
		ui.source = null;
	});
</script>

<a class="skip" href="#main">Skip to the page</a>

<header class="on-chrome">
	<a class="brand" href={resolve('/')}>
		<svg viewBox="0 0 24 24" width="24" height="24" aria-hidden="true">
			<rect class="tile" width="24" height="24" rx="6" />
			<path class="handle" d="M12.8 11.2L6.9 17.1" />
			<circle class="head" cx="15.3" cy="8.7" r="4.6" />
			<rect class="jaw" x="15.3" y="7" width="7" height="3.4" rx="0.6" transform="rotate(-45 15.3 8.7)" />
		</svg>
		Foldout
	</a>
	<nav aria-label="Site">
		{#each places as { label, href, here, count } (label)}
			<a {href} aria-current={here ? 'page' : undefined}
				>{label}{#if count}<span class="count" title="Parts in the current job"
						><span class="sr-only">, parts in the current job:</span>{count}</span
					>{/if}</a
			>
		{/each}
	</nav>
	<a
		class="search"
		href={resolve('/search')}
		role="button"
		aria-keyshortcuts="Control+K Meta+K"
		onclick={(event) => {
			event.preventDefault();
			openPalette();
		}}
	>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<circle cx="7" cy="7" r="4.75" />
			<path d="M10.5 10.5 14 14" />
		</svg>
		<span class="words">Search <span class="long">manuals, parts, figures…</span></span>
		<kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
	</a>
	<a class="add field primary" href={resolve('/library/add')}>Add a manual</a>
	<ThemeToggle />
</header>

<main id="main" class={{ beside: ui.source !== null }}>
	{@render children()}
</main>

<CommandPalette manuals={data.manuals} />
<SourceDrawer />
<JobToast />

<style>
	.skip {
		position: absolute;
		left: -100rem;
	}

	.skip:focus {
		left: var(--gutter);
		top: 0.5rem;
		z-index: 30;
		padding: var(--fo-space-1) var(--fo-space-2);
		background: var(--fo-color-surface);
	}

	header {
		display: flex;
		align-items: center;
		gap: var(--fo-space-5);
		height: var(--fo-size-bar);
		padding: 0 var(--gutter);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		font-size: var(--fo-font-size-md);
	}

	.brand {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
		font-size: 1.0625rem;
		font-weight: 700;
		letter-spacing: -0.02em;
		text-decoration: none;
	}

	.brand .tile,
	.brand .jaw {
		fill: var(--fo-color-feature);
	}

	.brand .head {
		fill: var(--fo-color-highlight);
	}

	.brand .handle {
		fill: none;
		stroke: var(--fo-color-highlight);
		stroke-width: 3.4;
		stroke-linecap: round;
	}

	nav {
		display: flex;
		gap: 0.125rem;
	}

	nav a {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
		min-height: var(--fo-size-control);
		padding: 0 var(--fo-space-3);
		border-radius: var(--fo-radius-md);
		white-space: nowrap;
		color: var(--fo-color-muted);
		font-weight: var(--fo-font-weight-medium);
		text-decoration: none;
	}

	nav a:hover,
	nav a[aria-current] {
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
	}

	nav a[aria-current] {
		font-weight: var(--fo-font-weight-semibold);
	}

	.count {
		min-width: 1.25rem;
		padding: 0 0.375rem;
		border-radius: var(--fo-radius-pill);
		background: var(--fo-color-highlight);
		color: var(--fo-color-on-highlight);
		font-size: var(--fo-font-size-xs);
		font-weight: var(--fo-font-weight-semibold);
		line-height: 1.25rem;
		text-align: center;
	}

	.search {
		display: flex;
		align-items: center;
		gap: var(--fo-space-3);
		flex: 0 1 26rem;
		min-width: 0;
		height: var(--fo-size-control);
		margin-left: auto;
		padding: 0 var(--fo-space-3);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		border-radius: var(--fo-radius-md);
		background: var(--fo-color-surface);
		color: var(--fo-color-muted);
		text-decoration: none;
		white-space: nowrap;
		overflow: hidden;
	}

	.search svg {
		flex: none;
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	.search .words {
		flex: 1;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.search:hover {
		border-color: var(--fo-color-frame);
		color: var(--fo-color-ink);
	}

	.add {
		white-space: nowrap;
	}

	/* Pages lay themselves out by the width of this, which is narrower while the source drawer is open. */
	main {
		padding: var(--fo-space-6) var(--gutter) var(--fo-space-16);
		container: main / inline-size;
	}

	@media (min-width: 72rem) {
		main.beside {
			margin-right: min(42rem, 50vw);
		}
	}

	@media (max-width: 48rem) {
		header {
			gap: var(--fo-space-3);
		}

		nav {
			gap: 0;
		}

		nav a {
			padding: 0 var(--fo-space-2);
		}

		/* The name of the site leads home too. */
		nav a:first-child,
		.long,
		.search kbd,
		.add {
			display: none;
		}

		.search {
			flex: 0 0 auto;
			justify-content: center;
			width: var(--fo-size-control);
			padding: 0;
			color: var(--fo-color-ink);
		}

		.search svg {
			display: block;
		}

		.search .words {
			position: absolute;
			flex: none;
			clip-path: inset(50%);
		}

		header > :global(button) {
			margin-left: calc(-1 * var(--fo-space-2));
		}
	}

	@media (max-width: 24rem) {
		header {
			gap: var(--fo-space-1);
			padding: 0 var(--fo-space-2);
		}

		nav a {
			padding: 0 0.375rem;
		}
	}
</style>
