<script lang="ts">
	import { resolve } from '$app/paths';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import ManualCard from '#lib/components/ManualCard.svelte';
	import Recents from '#lib/components/Recents.svelte';
	import { count, plural, searchHref } from '#lib/manual.ts';
	import { openPalette } from '#lib/state/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const total = (type: string) => data.manuals.reduce((sum, manual) => sum + count(manual, type), 0);
	const totals = $derived(
		[
			[data.manuals.length, 'manual'],
			[total('section'), 'section'],
			[total('figure'), 'figure'],
			[total('part_row'), 'part'],
			[total('table'), 'table'],
			[total('notice'), 'warning and note']
		] as const
	);
	const withParts = $derived(data.manuals.filter((manual) => count(manual, 'part_row') > 0).length);
	/** Things worth trying, each of which the library can answer. */
	const tries = ['MS24524-22', '5930-01-376-2001', 'battery charging', 'control box', 'lockout'];
</script>

<svelte:head><title>Foldout</title></svelte:head>

<div class="page">
	<section class="find" aria-labelledby="find">
		<h1 id="find">Find it in your manuals</h1>
		<form action={resolve('/search')} role="search">
			<input
				class="field"
				type="search"
				name="q"
				aria-label="Search manuals, parts, figures and sections"
				placeholder="Part number, stock number, figure, section or words"
				onfocus={(event) => {
					event.currentTarget.blur();
					openPalette();
				}}
			/>
			<button class="field primary">Search</button>
		</form>
		<p class="tries small">
			<span class="muted">Try</span>
			{#each tries as q (q)}
				<a class="chip" href={searchHref(q)}>{q}</a>
			{/each}
		</p>
	</section>

	<section aria-labelledby="recent">
		<h2 id="recent">Pick up where you left off</h2>
		<Recents />
	</section>

	<section aria-labelledby="library">
		<div class="head">
			<h2 id="library">Library</h2>
			<span>
				<a href={resolve('/library/add')}>Add a manual</a>
				<a href={resolve('/library')}>All {plural(data.manuals.length, 'manual')}</a>
			</span>
		</div>
		<ul class="cards manuals">
			{#each data.manuals.slice(0, 6) as manual (manual.id)}
				<li><ManualCard {manual} /></li>
			{/each}
		</ul>
		<p class="totals muted small">
			In the library:
			{totals
				.filter(([n]) => n > 0)
				.map(([n, word]) => plural(n, word))
				.join(' · ')}
		</p>
	</section>

	<div class="pair">
		<section aria-labelledby="shared">
			<h2 id="shared">Shared across manuals</h2>
			<div class="planned small">
				<p>
					<strong>Parts and equipment that more than one manual names</strong> will be listed here:
					the same stock number in two catalogs, or a procedure in one manual for a part in another.
				</p>
				<p>
					{#if withParts < 2}
						Today {withParts === 1 ? 'one manual in this library has' : 'no manual here has'} a parts
						list, so there is nothing to compare yet. A part's own page already lists every figure
						it is in.
					{:else}
						Not built yet. A part's own page already lists every manual and figure it is in.
					{/if}
				</p>
			</div>
		</section>

		<section aria-labelledby="agents">
			<h2 id="agents">Agents can read this library</h2>
			<div class="card small">
				<p>
					Claude and other agents search these manuals, read sections with their warnings, look at
					figures and look up parts through the library's MCP server.
				</p>
				{#if data.mcpUrl}
					<p class="endpoint">
						<code class="mono">{data.mcpUrl}</code>
						<CopyLink href={data.mcpUrl} label="Copy" />
					</p>
				{/if}
				<p><a href={resolve('/agents')}>How to connect an agent</a></p>
			</div>
		</section>
	</div>
</div>

<style>
	.find {
		padding: 2rem 0 1rem;
		max-width: 46rem;
	}

	form {
		display: flex;
		gap: 0.5rem;
		margin: 1rem 0 0.75rem;
	}

	input {
		flex: 1;
		padding: 0.75rem 1rem;
		font-size: 1.125rem;
	}

	.tries {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.375rem;
	}

	.tries a {
		text-decoration: none;
	}

	.tries a:hover {
		border-color: var(--accent);
		color: var(--accent);
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: 1rem;
	}

	.head a {
		margin-left: 1rem;
		font-size: 0.875rem;
	}

	.manuals {
		grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
	}

	.totals {
		margin: 0.75rem 0 0;
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
		gap: 0 2rem;
	}

	.card p:last-child {
		margin-bottom: 0;
	}

	.endpoint {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.25rem 0.5rem;
		padding: 0.375rem 0.625rem;
		border-radius: 6px;
		background: var(--sunken);
	}

	.endpoint code {
		overflow-wrap: anywhere;
	}

	@media (max-width: 40rem) {
		.find {
			padding-top: 0.5rem;
		}

		form button {
			display: none;
		}
	}
</style>
