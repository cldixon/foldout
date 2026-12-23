<script lang="ts">
	import { resolve } from '$app/paths';
	import { blockName, manualName, pageHref, typeLabel } from '#lib/blocks.ts';
	import BlockView from '#lib/components/BlockView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const block = $derived(data.block);
	const name = $derived(blockName(block.annotation, block.content));
	const part = $derived(block.annotation.type === 'part_row' ? block.annotation.data : null);
	const nsns = $derived(Array.isArray(part?.nsns) ? part.nsns.join(', ') : '');
</script>

<svelte:head><title>{name} · {manualName(data.manual)}</title></svelte:head>

<nav aria-label="Location">
	<a href={resolve('/manuals/[id]', { id: data.manual.id })}>{manualName(data.manual)}</a>
	{#each block.ancestors as { annotation, content } (annotation.block_id)}
		{' / '}<a href={resolve('/blocks/[id]', { id: annotation.block_id })}
			>{blockName(annotation, content)}</a
		>
	{/each}
</nav>

<h1>{name}</h1>
<p>
	{typeLabel(block.annotation.type)},
	<a href={pageHref(block.annotation)}>page {block.annotation.anchor.page}</a>
</p>

{#each block.notices as notice (notice.annotation.block_id)}
	<BlockView block={notice} />
{/each}

{#if part}
	<dl>
		<dt>Part number</dt>
		<dd>{part.part_number}</dd>
		<dt>Manufacturer code</dt>
		<dd>{part.cagec}</dd>
		{#if nsns}
			<dt>Stock number</dt>
			<dd>{nsns}</dd>
		{/if}
		<dt>Quantity</dt>
		<dd>{part.quantity ?? 'Not given'}</dd>
	</dl>
{/if}

{#if block.content?.text}
	<h2>As printed</h2>
	<p class="text">{block.content.text}</p>
{/if}

{#if block.links.length > 0}
	<h2>Links</h2>
	<ul>
		{#each block.links as link, i (i)}
			<li>
				<span class="muted">{typeLabel(link.type)} {link.direction === 'in' ? 'from' : 'to'}</span>
				{#if link.annotation}
					<a href={resolve('/blocks/[id]', { id: link.annotation.block_id })}>
						{blockName(link.annotation, link.content)}
					</a>
					<span class="muted">page {link.annotation.anchor.page}</span>
				{:else}
					{link.ref ?? 'a missing block'} <strong>(not found in the manual)</strong>
				{/if}
			</li>
		{/each}
	</ul>
{/if}

{#if block.children.length > 0}
	<h2>Contains</h2>
	{#each block.children as child (child.annotation.block_id)}
		<BlockView block={child} />
	{/each}
{/if}

<style>
	nav {
		margin-bottom: 1.5rem;
		font-size: 0.875rem;
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1.5rem;
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
		font-family: var(--mono);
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
