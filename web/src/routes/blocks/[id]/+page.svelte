<script lang="ts">
	import { blockHref, blockName, drawingHref, sourceHref, typeLabel } from '#lib/blocks.ts';
	import BlockView from '#lib/components/BlockView.svelte';
	import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
	import ManualHeader from '#lib/components/ManualHeader.svelte';
	import { manualName } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const block = $derived(data.block);
	const name = $derived(blockName(block.annotation, block.content));
	const part = $derived(block.annotation.type === 'part_row' ? block.annotation.data : null);
	const nsns = $derived(Array.isArray(part?.nsns) ? part.nsns.join(', ') : '');
	const drawing = $derived(drawingHref(block));
</script>

<svelte:head><title>{name} · {manualName(data.manual)}</title></svelte:head>

<ManualHeader manual={data.manual} />

<Breadcrumbs
	items={[
		...block.ancestors.map(({ annotation, content }) => ({
			label: blockName(annotation, content),
			href: blockHref(annotation.block_id)
		})),
		{ label: name }
	]}
/>

<div class="detail">
	<div>
		<h1>{name}</h1>
		<p class="muted">{typeLabel(block.annotation.type)}</p>

		{#each block.notices as notice (notice.annotation.block_id)}
			<BlockView block={notice} />
		{/each}

		{#if block.content?.text}
			<h2>As printed</h2>
			<p class="text">{block.content.text}</p>
		{/if}

		{#if block.children.length > 0}
			<h2>Contains</h2>
			{#each block.children as child (child.annotation.block_id)}
				<BlockView block={child} />
			{/each}
		{/if}
	</div>

	<aside aria-label="About this block">
		<ul class="actions">
			<li>
				<a href={sourceHref(block.annotation)}>
					See it on page {block.annotation.anchor.page}
				</a>
			</li>
			{#if drawing}<li><a href={drawing}>Open the drawing</a></li>{/if}
		</ul>

		{#if part}
			<h2>Part</h2>
			<dl class="facts">
				<dt>Part number</dt>
				<dd class="mono">{part.part_number}</dd>
				<dt>Manufacturer code</dt>
				<dd class="mono">{part.cagec}</dd>
				{#if nsns}
					<dt>Stock number</dt>
					<dd class="mono">{nsns}</dd>
				{/if}
				<dt>Quantity</dt>
				<dd class="mono">{part.quantity ?? 'Not given'}</dd>
			</dl>
		{/if}

		{#if block.links.length > 0}
			<h2>Links</h2>
			<ul class="links">
				{#each block.links as link, i (i)}
					<li>
						<span class="muted">
							{typeLabel(link.type)}
							{link.direction === 'in' ? 'from' : 'to'}
						</span>
						{#if link.annotation}
							<a href={blockHref(link.annotation.block_id)}>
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
	</aside>
</div>

<style>
	/* What the block says, beside what is known about it. */
	.detail {
		display: grid;
		grid-template-columns: minmax(0, 48rem) minmax(16rem, 26rem);
		gap: 1rem 4rem;
		align-items: start;
	}

	.text {
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.5rem;
	}

	.links li {
		padding: 0.25rem 0;
		overflow-wrap: anywhere;
	}

	aside h2 {
		margin-top: 1.5rem;
	}

	@media (max-width: 60rem) {
		.detail {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
