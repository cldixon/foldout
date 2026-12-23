<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page as currentPage } from '$app/state';
	import { fileHref, manualName } from '#lib/blocks.ts';
	import BlockView from '#lib/components/BlockView.svelte';
	import type { Block } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const count = $derived(data.manual.document.source.page_count);
	const requested = $derived(currentPage.url.searchParams.get('block'));
	let hovered = $state<string | null>(null);
	const active = $derived(hovered ?? requested);

	// A drawing's callouts are listed in the figure view instead.
	const blocks = $derived(
		data.blocks.filter(
			(b) => b.annotation.type !== 'callout' || b.annotation.block_id === requested
		)
	);
	const sheets = $derived(data.blocks.filter((b) => b.annotation.type === 'figure_sheet'));

	const pageLink = (page: number) =>
		resolve('/manuals/[id]/pages/[page]', { id, page: String(page) });

	function boxes({ annotation }: Block) {
		if (annotation.data.implied) return [];
		return [annotation.anchor, ...(annotation.continued ?? [])]
			.filter((anchor) => anchor.page === data.page.page)
			.map((anchor) => anchor.bbox);
	}

	function openPage(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		const page = Number(new FormData(event.currentTarget).get('page'));
		if (Number.isInteger(page) && page >= 1 && page <= count) goto(pageLink(page));
	}

	/** Brings the block that the address names into view. */
	function reveal(blockId: string) {
		return (element: HTMLElement) => {
			if (blockId === requested) element.scrollIntoView({ block: 'nearest' });
		};
	}
</script>

<svelte:head>
	<title>Page {data.page.page} · {manualName(data.manual)}</title>
</svelte:head>

<div class="bar">
	<a href={resolve('/manuals/[id]', { id })}>{manualName(data.manual)}</a>
	<nav aria-label="Pages">
		{#if data.page.page > 1}<a href={pageLink(data.page.page - 1)}>Previous</a>{/if}
		<form onsubmit={openPage}>
			<label>
				Page
				<input type="number" name="page" min="1" max={count} value={data.page.page} />
			</label>
			of {count}
		</form>
		{#if data.page.page < count}<a href={pageLink(data.page.page + 1)}>Next</a>{/if}
	</nav>
</div>

<div class="reader">
	<section aria-label="Original page">
		{#if data.page.image}
			<div class="sheet" style:aspect-ratio="{data.page.width} / {data.page.height}">
				<img src={fileHref(id, data.page.image)} alt="Page {data.page.page} of the manual" />
				<svg viewBox="0 0 {data.page.width} {data.page.height}" aria-hidden="true">
					{#each blocks as block (block.annotation.block_id)}
						{#each boxes(block) as [left, top, right, bottom], i (i)}
							<!-- svelte-ignore a11y_no_static_element_interactions -->
							<rect
								x={left - 2}
								y={top - 2}
								width={right - left + 4}
								height={bottom - top + 4}
								class={{ active: active === block.annotation.block_id }}
								onpointerenter={() => (hovered = block.annotation.block_id)}
								onpointerleave={() => (hovered = null)}
							/>
						{/each}
					{/each}
				</svg>
			</div>
		{:else}
			<p>This page is not shown. {data.page.reason}</p>
		{/if}
	</section>

	<section aria-label="Extracted text" class="blocks">
		{#each sheets as { annotation } (annotation.block_id)}
			<p>
				<a
					href={resolve('/manuals/[id]/figures/[figure]/[sheet]', {
						id,
						figure: String(annotation.data.figure),
						sheet: String(annotation.data.sheet)
					})}>Open this drawing with its parts</a
				>
			</p>
		{/each}
		{#each blocks as block (block.annotation.block_id)}
			<!-- svelte-ignore a11y_no_static_element_interactions -->
			<div
				class={['block', { active: active === block.annotation.block_id }]}
				onpointerenter={() => (hovered = block.annotation.block_id)}
				onpointerleave={() => (hovered = null)}
				{@attach reveal(block.annotation.block_id)}
			>
				<BlockView {block} />
			</div>
		{:else}
			<p class="muted">Nothing was extracted from this page.</p>
		{/each}
	</section>
</div>

<style>
	.bar,
	nav,
	form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.75rem;
	}

	.bar {
		justify-content: space-between;
		margin-bottom: 1rem;
	}

	input {
		width: 5rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--surface);
		color: inherit;
		font: inherit;
	}

	.reader {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	.sheet {
		position: sticky;
		top: 1rem;
		border: 1px solid var(--line);
		background: #fff;
	}

	.sheet img,
	.sheet svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	rect {
		fill: transparent;
	}

	rect.active {
		fill: rgb(255 196 0 / 0.25);
		stroke: #b27b00;
	}

	.block {
		border-bottom: 1px solid var(--line);
	}

	.block.active {
		background: var(--mark);
	}

	@media (max-width: 50rem) {
		.reader {
			grid-template-columns: 1fr;
		}

		.sheet {
			position: relative;
			top: 0;
		}
	}
</style>
