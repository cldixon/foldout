<script lang="ts">
	import { resolve } from '$app/paths';
	import { manualName } from '#lib/blocks.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Foldout</title></svelte:head>

<h1>Library</h1>

{#if data.manuals.length === 0}
	<p class="muted">No manuals have been loaded yet.</p>
{:else}
	<ul>
		{#each data.manuals as manual (manual.id)}
			<li>
				<a href={resolve('/manuals/[id]', { id: manual.id })}>{manualName(manual)}</a>
				<div class="muted">
					{manual.document.identifiers.map((i) => `${i.system} ${i.value}`).join(', ')}.
					{manual.document.source.page_count} pages.
				</div>
			</li>
		{/each}
	</ul>
{/if}

<style>
	ul {
		margin: 1.5rem 0;
		padding: 0;
		list-style: none;
	}

	li {
		padding: 1rem 0;
		border-top: 1px solid var(--line);
	}

	a {
		font-size: 1.125rem;
		font-weight: 600;
	}
</style>
