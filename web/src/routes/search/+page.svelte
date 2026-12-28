<script lang="ts">
	import { Kbd } from '#lib/components/ui/kbd/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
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
		<Input
		
			type="search"
			name="q"
			aria-label="Search manuals, parts, figures and sections"
			placeholder="Part number, stock number, figure, section or words"
			value={data.q}
			autofocus={!data.q}
		/>
		{#if data.manual}<input type="hidden" name="manual" value={data.manual.id} />{/if}
		<Button size="lg" type="submit">Search</Button>
	</form>
	<p class="muted small scope">
		{#if data.manual}
			In {manualName(data.manual)}.
			<a href={data.q ? searchHref(data.q) : resolve('/search')}>Search all manuals</a>
		{:else}
			In all manuals. Press <Kbd>Ctrl K</Kbd> or <Kbd>/</Kbd> anywhere for results as you type.
		{/if}
	</p>

	{#if !data.q}
		<p class="planned">
			Part numbers work with or without dashes. Use <span class="mono">"a phrase"</span> to require
			words and <span class="mono">-word</span> to leave them out.
		</p>
	{:else if data.missing}
		<div class="planned" role="status">
			<p>
				No part or stock number in {data.manual ? 'this manual' : 'the library'} is
				<strong class="mono">{data.q}</strong>.
			</p>
			{#if data.close.length > 0}
				<p>These are one character off. Check the number before you use one:</p>
				<ul class="close">
					{#each data.close as part (part.key)}
						<li>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a class="mono" href={part.href}>{part.title}</a>
							{part.detail}
						</li>
					{/each}
				</ul>
			{/if}
		</div>
	{:else if data.results.length === 0}
		<p class="planned">Nothing matched “{data.q}”. Part numbers work with or without dashes.</p>
	{/if}
	{#if data.results.length > 0}
		{#if groups.length > 1}
			<div class="chips" role="group" aria-label="Show">
				<Button variant="outline" size="sm" class="chip" aria-pressed={kind === null} onclick={() => (only = null)}>
					All {data.results.length}
				</Button>
				{#each groups as g (g.kind)}
					<Button variant="outline" size="sm" class="chip" aria-pressed={kind === g.kind} onclick={() => (only = g.kind)}>
						{g.label}
						{g.results.length}
					</Button>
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
								{#if result.only}<span class="only">Only for {result.only.join(', ')}</span>{/if}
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
		gap: var(--fo-space-2);
	}

	form :global(input[type='search']) {
		flex: 1;
		padding: var(--fo-space-2) var(--fo-space-4);
		font-size: var(--fo-font-size-body);
	}

	.scope {
		margin: var(--fo-space-2) 0 var(--fo-space-5);
	}

	h2 {
		margin: var(--fo-space-7) 0 var(--fo-space-1);
		font-size: var(--fo-font-size-md);
		letter-spacing: var(--fo-letter-spacing-label);
		text-transform: uppercase;
		color: var(--fo-color-muted);
	}

	h2 .muted {
		font-weight: var(--fo-font-weight-regular);
	}

	.rows > li {
		padding: var(--fo-space-3) 0;
		overflow-wrap: anywhere;
	}

	.rows a {
		text-decoration: none;
	}

	.rows a:hover strong {
		text-decoration: underline;
	}

	.close {
		margin: var(--fo-space-2) 0 0;
		padding: 0;
		list-style: none;
	}

	.close li {
		padding: var(--fo-space-1) 0;
	}

	.only {
		margin-left: var(--fo-space-2);
		font-weight: var(--fo-font-weight-semibold);
	}

	.detail {
		margin-left: var(--fo-space-2);
		color: var(--fo-color-ink);
	}

	.snippet {
		display: block;
		margin-top: 0.125rem;
		color: var(--fo-color-ink);
	}

	.rows a:hover .lead {
		text-decoration: underline;
	}
</style>
