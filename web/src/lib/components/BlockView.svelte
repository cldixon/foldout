<script lang="ts">
	import { resolve } from '$app/paths';
	import { blockText, typeLabel } from '#lib/blocks.ts';
	import type { Block } from '#lib/types.ts';

	let { block }: { block: Block } = $props();

	const text = $derived(blockText(block.content));
</script>

<article data-type={block.annotation.type}>
	<a class="type" href={resolve('/blocks/[id]', { id: block.annotation.id })}>
		{typeLabel(block.annotation.type)}
	</a>
	{#if text}
		<p>{text}</p>
	{:else}
		<p class="muted">No text</p>
	{/if}
</article>

<style>
	article {
		display: grid;
		grid-template-columns: 7rem minmax(0, 1fr);
		gap: 1rem;
		padding: 0.625rem 0;
		border-bottom: 1px solid var(--line);
	}

	.type {
		font-size: 0.8125rem;
		line-height: 1.5rem;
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
	[data-type='figure'] p {
		font-weight: 600;
	}

	[data-type='part_row'] p {
		font-family: var(--mono);
		font-size: 0.875rem;
	}

	@media (max-width: 40rem) {
		article {
			grid-template-columns: 1fr;
			gap: 0;
		}
	}
</style>
