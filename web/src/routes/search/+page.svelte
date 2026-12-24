<script lang="ts">
	import { resolve } from '$app/paths';
	import { blockName, pageHref, typeLabel } from '#lib/blocks.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>{data.q || 'Search'} · Foldout</title></svelte:head>

<h1>{data.q ? `Results for “${data.q}”` : 'Search'}</h1>

{#if data.q && data.hits.length === 0}
	<p>Nothing matched. Part numbers work with or without dashes.</p>
{/if}

<ol>
	{#each data.hits as hit (hit.annotation.block_id)}
		<li>
			<a href={resolve('/blocks/[id]', { id: hit.annotation.block_id })}>
				{blockName(hit.annotation, hit.content)}
			</a>
			<div>
				{#each hit.snippet as part, i (i)}{#if part.hit}<mark>{part.text}</mark
						>{:else}{part.text}{/if}{/each}
			</div>
			<div class="muted">
				{typeLabel(hit.annotation.type)} in {hit.manual_title},
				<a href={pageHref(hit.annotation)}>page {hit.annotation.anchor.page}</a>
			</div>
		</li>
	{/each}
</ol>

<style>
	ol {
		margin: 1.5rem 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 1rem 0;
		border-top: 1px solid var(--line);
		max-width: 60rem;
		overflow-wrap: anywhere;
	}
</style>
