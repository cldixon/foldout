<script lang="ts">
	import { resolve } from '$app/paths';
	import { typeLabel } from '#lib/blocks.ts';
	import type { Block } from '#lib/types.ts';

	let { block }: { block: Block } = $props();

	const text = $derived(block.content?.text || block.annotation.data.title);
</script>

<article data-type={block.annotation.type}>
	<a class="type" href={resolve('/blocks/[id]', { id: block.annotation.block_id })}>
		{typeLabel(block.annotation.type)}
	</a>
	<p>{text}</p>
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
	[data-type='parts_list'] p {
		font-weight: 600;
	}

	[data-type='part_row'] p,
	[data-type='index_entry'] p {
		font-family: var(--mono);
		font-size: 0.8125rem;
	}
</style>
