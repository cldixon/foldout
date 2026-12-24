<script lang="ts">
	import '../app.css';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { manualName } from '#lib/manual.ts';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();

	/** The manual that the open page belongs to. Search can be kept to it. */
	const manual = $derived(page.data.manual);
	const onSearch = $derived(page.route.id === '/search');
</script>

<a class="skip" href="#main">Skip to the page</a>

<header>
	<a class="brand" href={resolve('/')}>Foldout</a>
	<nav aria-label="Site">
		<a href={resolve('/')} aria-current={page.route.id === '/' ? 'page' : undefined}>Library</a>
	</nav>
	<form action={resolve('/search')} role="search">
		<input
			class="field"
			type="search"
			name="q"
			aria-label="Search"
			placeholder="Part number, section or words"
			value={onSearch ? page.url.searchParams.get('q') : ''}
		/>
		{#if manual}
			<select class="field" name="manual" aria-label="Where to search">
				<option value={manual.id}>In {manualName(manual)}</option>
				<option value="">In all manuals</option>
			</select>
		{/if}
		<button class="field">Search</button>
	</form>
</header>

<main id="main">
	{@render children()}
</main>

<style>
	.skip {
		position: absolute;
		left: -100rem;
	}

	.skip:focus {
		left: var(--gutter);
		top: 0.5rem;
		z-index: 1;
		padding: 0.25rem 0.5rem;
		background: var(--surface);
	}

	header {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 1.5rem;
		padding: 0.625rem var(--gutter);
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}

	.brand {
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}

	nav a {
		color: var(--muted);
		text-decoration: none;
	}

	nav a:hover,
	nav a[aria-current] {
		color: var(--ink);
	}

	form {
		display: flex;
		flex: 1 1 20rem;
		min-width: 0;
		gap: 0.5rem;
		max-width: 44rem;
		margin-left: auto;
	}

	input {
		flex: 1 1 10rem;
	}

	select {
		flex: 0 1 auto;
		max-width: 16rem;
		text-overflow: ellipsis;
	}

	main {
		padding: 1.5rem var(--gutter) 4rem;
	}

	@media (max-width: 40rem) {
		form {
			flex-wrap: wrap;
		}

		input {
			flex-basis: 100%;
		}

		select {
			flex: 1 1 8rem;
			max-width: none;
		}
	}
</style>
