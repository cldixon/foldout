<script lang="ts">
	import '@foldout/design-system/tokens.css';
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CommandPalette from '#lib/components/CommandPalette.svelte';
	import SourceDrawer from '#lib/components/SourceDrawer.svelte';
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
		{ label: 'Agents', href: resolve('/agents'), here: at.startsWith('/agents') }
	]);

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

<header>
	<a class="brand" href={resolve('/')}>Foldout</a>
	<nav aria-label="Site">
		{#each places as { label, href, here } (label)}
			<a {href} aria-current={here ? 'page' : undefined}>{label}</a>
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
		<span>Search <span class="long">manuals, parts, figures…</span></span>
		<kbd>{mac ? '⌘K' : 'Ctrl K'}</kbd>
	</a>
	<a class="add field" href={resolve('/library/add')}>Add a manual</a>
</header>

<main id="main" class={{ beside: ui.source !== null }}>
	{@render children()}
</main>

<CommandPalette manuals={data.manuals} />
<SourceDrawer />

<style>
	.skip {
		position: absolute;
		left: -100rem;
	}

	.skip:focus {
		left: var(--gutter);
		top: 0.5rem;
		z-index: 30;
		padding: 0.25rem 0.5rem;
		background: var(--surface);
	}

	header {
		display: flex;
		align-items: center;
		gap: 0.5rem 1.25rem;
		padding: 0.5rem var(--gutter);
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}

	.brand {
		font-weight: 700;
		font-size: 1.0625rem;
		color: var(--ink);
		text-decoration: none;
	}

	nav {
		display: flex;
		gap: 0.25rem;
	}

	nav a {
		padding: 0.25rem 0.5rem;
		border-radius: 6px;
		color: var(--muted);
		text-decoration: none;
	}

	nav a:hover {
		color: var(--ink);
	}

	nav a[aria-current] {
		background: var(--sunken);
		color: var(--ink);
		font-weight: 600;
	}

	.search {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: 0.75rem;
		flex: 0 1 26rem;
		min-width: 0;
		margin-left: auto;
		padding: 0.3125rem 0.5rem 0.3125rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--bg);
		color: var(--muted);
		text-decoration: none;
		white-space: nowrap;
		overflow: hidden;
	}

	.search:hover {
		border-color: var(--accent);
	}

	.add {
		white-space: nowrap;
		font-size: 0.9375rem;
	}

	/* Pages lay themselves out by the width of this, which is narrower while the source drawer is open. */
	main {
		padding: 1.5rem var(--gutter) 5rem;
		container: main / inline-size;
	}

	@media (min-width: 72rem) {
		main.beside {
			margin-right: min(42rem, 50vw);
		}
	}

	@media (max-width: 48rem) {
		header {
			gap: 0.5rem;
		}

		nav a {
			padding: 0.25rem 0.375rem;
		}

		.long,
		.search kbd,
		.add {
			display: none;
		}

		.search {
			flex: 0 0 auto;
		}
	}
</style>
