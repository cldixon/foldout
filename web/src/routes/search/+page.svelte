<script lang="ts">
	import { blockHref, blockName, sourceHref, typeLabel } from '#lib/blocks.ts';
	import { manualName, searchHref } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** How many hits there are of each type of block, most first. */
	const types = $derived(
		Array.from(
			Map.groupBy(data.hits, (hit) => hit.annotation.type),
			([type, hits]) => ({ type, count: hits.length })
		).sort((a, b) => b.count - a.count)
	);
	let only = $state<string | null>(null);
	const type = $derived(types.some((t) => t.type === only) ? only : null);
	const hits = $derived(data.hits.filter((hit) => !type || hit.annotation.type === type));
</script>

<svelte:head><title>{data.q || 'Search'} · Foldout</title></svelte:head>

<div class="narrow">
	<h1>{data.q ? `Results for “${data.q}”` : 'Search'}</h1>
	<p class="muted">
		{#if data.manual}
			In {manualName(data.manual)}.
			{#if data.q}<a href={searchHref(data.q)}>Search all manuals</a>{/if}
		{:else}
			In all manuals.
		{/if}
	</p>

	{#if !data.q}
		<p>Search for a part number, a stock number, a section or any words.</p>
	{:else if data.hits.length === 0}
		<p>Nothing matched. Part numbers work with or without dashes.</p>
	{:else}
		{#if types.length > 1}
			<div class="types" role="group" aria-label="Show">
				<button class="field" aria-pressed={type === null} onclick={() => (only = null)}>
					All {data.hits.length}
				</button>
				{#each types as t (t.type)}
					<button class="field" aria-pressed={type === t.type} onclick={() => (only = t.type)}>
						{typeLabel(t.type)}
						{t.count}
					</button>
				{/each}
			</div>
		{/if}

		<ol class="rows">
			{#each hits as hit (hit.annotation.block_id)}
				<li>
					<a href={blockHref(hit.annotation.block_id)}>
						{blockName(hit.annotation, hit.content)}
					</a>
					<div>
						{#each hit.snippet as part, i (i)}{#if part.hit}<mark>
									{part.text}
								</mark>{:else}{part.text}{/if}{/each}
					</div>
					<div class="muted">
						{typeLabel(hit.annotation.type)}
						{#if !data.manual}in {hit.manual_title},{/if}
						<a href={sourceHref(hit.annotation)}>page {hit.annotation.anchor.page}</a>
					</div>
				</li>
			{/each}
		</ol>
	{/if}
</div>

<style>
	.types {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem;
		margin: 1rem 0;
	}

	.types button {
		padding: 0.125rem 0.625rem;
		font-size: 0.875rem;
	}

	.types [aria-pressed='true'] {
		border-color: var(--accent);
		color: var(--accent);
		font-weight: 600;
	}

	li {
		overflow-wrap: anywhere;
	}
</style>
