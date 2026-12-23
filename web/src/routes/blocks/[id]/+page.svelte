<script lang="ts">
	import { resolve } from '$app/paths';
	import { blockName, blockText, typeLabel } from '#lib/blocks.ts';
	import BlockView from '#lib/components/BlockView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const block = $derived(data.block);
	const page = $derived(block.annotation.anchor?.page);
	const manualHref = $derived(resolve('/manuals/[id]', { id: data.manual.id }));
</script>

<svelte:head>
	<title>{blockName(block.annotation, block.content)} · {data.manual.title}</title>
</svelte:head>

<nav aria-label="Location">
	<a href={manualHref}>{data.manual.title}</a>
	{#each block.ancestors as ancestor (ancestor.annotation.id)}
		/ <a href={resolve('/blocks/[id]', { id: ancestor.annotation.id })}>
			{blockName(ancestor.annotation, ancestor.content)}
		</a>
	{/each}
</nav>

<h1>{typeLabel(block.annotation.type)}</h1>
{#if page}<p><a href="{manualHref}?page={page}">Page {page}</a></p>{/if}
<p class="text">{blockText(block.content)}</p>

{#if block.links.length > 0}
	<h2>Links</h2>
	<ul>
		{#each block.links as link (link.direction + link.type + link.block_id)}
			<li>
				<span class="muted">{typeLabel(link.type)} {link.direction === 'in' ? 'from' : 'to'}</span>
				{#if link.annotation}
					<a href={resolve('/blocks/[id]', { id: link.block_id })}>
						{blockName(link.annotation, link.content)}
					</a>
				{:else}
					{link.block_id} <strong>(unmatched)</strong>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if block.children.length > 0}
	<h2>Contains</h2>
	{#each block.children as child (child.annotation.id)}
		<BlockView block={child} />
	{/each}
{/if}

<style>
	nav {
		margin-bottom: 1.5rem;
		font-size: 0.875rem;
	}

	.text {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	ul {
		padding: 0;
		list-style: none;
	}
</style>
