<script lang="ts">
	import { resolve } from '$app/paths';
	import { typeLabel } from '#lib/blocks.ts';
	import type { Block } from '#lib/types.ts';

	let { block }: { block: Block } = $props();

	const { type, data } = $derived(block.annotation);
	const text = $derived(block.content?.text || data.title);
	const label = $derived(typeLabel(typeof data.severity === 'string' ? data.severity : type));
	const cells = $derived(type === 'table_row' ? block.content?.fields?.cells : undefined);
</script>

<article data-type={type} data-severity={data.severity} data-kind={data.kind}>
	<a class="type" href={resolve('/blocks/[id]', { id: block.annotation.block_id })}>
		{label}
	</a>
	{#if cells && cells.length > 1}
		<div class="cells">
			{#each cells as cell, i (i)}<p>{cell}</p>{/each}
		</div>
	{:else}
		<p>{text}</p>
	{/if}
</article>

<style>
	article {
		padding: 0.5rem 0.75rem;
	}

	.type {
		font-size: 0.8125rem;
		text-decoration: none;
	}

	.type:hover {
		text-decoration: underline;
	}

	p {
		margin: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	[data-type='section'] p,
	[data-type='figure'] p,
	[data-type='parts_list'] p,
	[data-type='table'] p,
	[data-type='table_row']:is([data-kind='header'], [data-kind='heading']) p {
		font-weight: 600;
	}

	[data-type='part_row'] p,
	[data-type='index_entry'] p {
		font-family: var(--mono);
		font-size: 0.8125rem;
	}

	.cells {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: minmax(0, 1fr);
		gap: 1rem;
	}

	[data-type='notice'] {
		border-left: 4px solid var(--muted);
	}

	[data-severity='danger'],
	[data-severity='warning'] {
		border-color: #c62828;
		background: rgb(198 40 40 / 0.08);
	}

	[data-severity='caution'] {
		border-color: #b27b00;
		background: rgb(178 123 0 / 0.1);
	}
</style>
