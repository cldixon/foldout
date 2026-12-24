<script lang="ts">
	import { resolve } from '$app/paths';
	import { manualName, searchHref } from '#lib/manual.ts';
	import { grouped, type ResultKind } from '#lib/search.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const groups = $derived(grouped(data.results));
	let only = $state<ResultKind | null>(null);
	const kind = $derived(groups.some((g) => g.kind === only) ? only : null);
	const shown = $derived(groups.filter((g) => !kind || g.kind === kind));
</script>

<svelte:head><title>{data.q || 'Search'} · Foldout</title></svelte:head>

<div class="page narrow">
	<h1 class="sr-only">Search</h1>
	<form action={resolve('/search')} role="search">
		<!-- svelte-ignore a11y_autofocus -->
		<input
			class="field"
			type="search"
			name="q"
			aria-label="Search manuals, parts, figures and sections"
			placeholder="Part number, stock number, figure, section or words"
			value={data.q}
			autofocus={!data.q}
		/>
		{#if data.manual}<input type="hidden" name="manual" value={data.manual.id} />{/if}
		<button class="field primary">Search</button>
	</form>
	<p class="muted small scope">
		{#if data.manual}
			In {manualName(data.manual)}.
			<a href={data.q ? searchHref(data.q) : resolve('/search')}>Search all manuals</a>
		{:else}
			In all manuals. Press <kbd>Ctrl K</kbd> or <kbd>/</kbd> anywhere for results as you type.
		{/if}
	</p>

	{#if !data.q}
		<p class="planned">
			Search for a part number, a stock number, a figure, a section or any words. Part numbers work
			with or without dashes, <span class="mono">"a phrase"</span> must be there and
			<span class="mono">-word</span> must not.
		</p>
	{:else if data.results.length === 0}
		<p class="planned">Nothing matched “{data.q}”. Part numbers work with or without dashes.</p>
	{:else}
		{#if groups.length > 1}
			<div class="chips" role="group" aria-label="Show">
				<button class="chip" aria-pressed={kind === null} onclick={() => (only = null)}>
					All {data.results.length}
				</button>
				{#each groups as g (g.kind)}
					<button class="chip" aria-pressed={kind === g.kind} onclick={() => (only = g.kind)}>
						{g.label}
						{g.results.length}
					</button>
				{/each}
			</div>
		{/if}

		{#each shown as group (group.kind)}
			<section aria-labelledby="kind-{group.kind}">
				<h2 id="kind-{group.kind}">
					{group.label} <span class="muted">{group.results.length}</span>
				</h2>
				<ol class="rows">
					{#each group.results as result (result.key)}
						<li>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a href={result.href}>
								{#if result.title}<strong class={{ mono: result.code }}>{result.title}</strong>{/if}
								{#if result.detail}<span class="detail">{result.detail}</span>{/if}
								{#if result.snippet.length > 0}
									<span class={['snippet', { lead: !result.title }]}>
										{#each result.snippet as part, i (i)}{#if part.hit}<mark>{part.text}</mark
												>{:else}{part.text}{/if}{/each}
									</span>
								{/if}
							</a>
							{#if result.where}<div class="muted small">{result.where}</div>{/if}
						</li>
					{/each}
				</ol>
			</section>
		{/each}
	{/if}
</div>

<style>
	.narrow {
		max-width: 52rem;
	}

	form {
		display: flex;
		gap: 0.5rem;
	}

	input[type='search'] {
		flex: 1;
		padding: 0.625rem 0.875rem;
		font-size: 1.0625rem;
	}

	.scope {
		margin: 0.5rem 0 1.25rem;
	}

	.chip {
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.chip[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	h2 {
		margin: 1.75rem 0 0.25rem;
		font-size: 0.875rem;
		letter-spacing: 0.04em;
		text-transform: uppercase;
		color: var(--muted);
	}

	h2 .muted {
		font-weight: 400;
	}

	.rows > li {
		padding: 0.625rem 0;
		overflow-wrap: anywhere;
	}

	.rows a {
		text-decoration: none;
	}

	.rows a:hover strong {
		text-decoration: underline;
	}

	.detail {
		margin-left: 0.5rem;
		color: var(--ink);
	}

	.snippet {
		display: block;
		margin-top: 0.125rem;
		color: var(--ink);
	}

	.rows a:hover .lead {
		text-decoration: underline;
	}
</style>
