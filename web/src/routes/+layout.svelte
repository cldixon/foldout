<script lang="ts">
	import '../app.css';
	import { page } from '$app/state';
	import type { LayoutProps } from './$types';

	let { children }: LayoutProps = $props();
</script>

<header>
	<a class="brand" href="/">Foldout</a>
	<form action="/search" role="search">
		<input
			type="search"
			name="q"
			aria-label="Search manuals"
			placeholder="Part number, section or words"
			value={page.url.pathname === '/search' ? page.url.searchParams.get('q') : ''}
		/>
		<button>Search</button>
	</form>
</header>

<main>
	{@render children()}
</main>

<style>
	header {
		display: flex;
		align-items: center;
		gap: 1.5rem;
		padding: 0.75rem 1.5rem;
		background: var(--surface);
		border-bottom: 1px solid var(--line);
	}

	.brand {
		font-weight: 700;
		color: var(--ink);
		text-decoration: none;
	}

	form {
		display: flex;
		flex: 1;
		min-width: 0;
		gap: 0.5rem;
		max-width: 36rem;
	}

	input,
	button {
		min-width: 0;
		padding: 0.5rem 0.75rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--bg);
		color: inherit;
		font: inherit;
	}

	input {
		flex: 1;
	}

	button {
		cursor: pointer;
	}

	main {
		max-width: 90rem;
		margin: 0 auto;
		padding: 2rem 1.5rem 4rem;
	}
</style>
