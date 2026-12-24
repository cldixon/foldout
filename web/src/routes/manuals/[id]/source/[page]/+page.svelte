<script lang="ts">
	import { goto } from '$app/navigation';
	import { page as currentPage } from '$app/state';
	import { blockHref, blockName, fileHref, typeLabel } from '#lib/blocks.ts';
	import { manualName, sourcePageHref } from '#lib/manual.ts';
	import type { Block } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const number = $derived(data.page.page);
	const count = $derived(data.manual.document.source.page_count);
	const requested = $derived(currentPage.url.searchParams.get('block'));
	let hovered = $state<string | null>(null);
	const active = $derived(hovered ?? requested);

	// A drawing's callouts are listed in the figure view instead.
	const blocks = $derived(
		data.blocks.filter(
			(b) =>
				(b.annotation.type !== 'callout' || b.annotation.block_id === requested) &&
				!b.annotation.data.implied
		)
	);

	function boxes({ annotation }: Block) {
		return [annotation.anchor, ...(annotation.continued ?? [])]
			.filter((anchor) => anchor.page === number)
			.map((anchor) => anchor.bbox);
	}

	function openPage(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		const page = Number(new FormData(event.currentTarget).get('page'));
		if (Number.isInteger(page) && page >= 1 && page <= count) goto(sourcePageHref(id, page));
	}

	/** The arrow keys turn the page, unless they are being used to type or to move in a control. */
	function turnPage(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if ((event.target as HTMLElement).closest('input, select, textarea, dialog, [role="button"]'))
			return;
		const to = event.key === 'ArrowLeft' ? number - 1 : event.key === 'ArrowRight' ? number + 1 : 0;
		if (to >= 1 && to <= count) goto(sourcePageHref(id, to));
	}

	/** Brings the block that the address names into view. */
	function reveal(blockId: string) {
		return (element: HTMLElement) => {
			if (blockId === requested) element.scrollIntoView({ block: 'nearest' });
		};
	}
</script>

<svelte:head>
	<title>Source page {number} · {manualName(data.manual)}</title>
</svelte:head>

<svelte:window onkeydown={turnPage} />

<div class="page wide">
	<div class="toolbar">
		<div>
			<h1>Source pages</h1>
			<span class="muted small">
				The PDF that this manual was read from, with what was read from each page.
			</span>
		</div>
		<nav aria-label="Pages">
			{#if number > 1}<a href={sourcePageHref(id, number - 1)} rel="prev">Previous</a>{/if}
			<form onsubmit={openPage}>
				<label>
					Page
					<input class="field" type="number" name="page" min="1" max={count} value={number} />
				</label>
				of {count}
			</form>
			{#if number < count}<a href={sourcePageHref(id, number + 1)} rel="next">Next</a>{/if}
		</nav>
	</div>

	<div class="source">
		<section aria-label="Scanned page" class="original">
			{#if data.page.image}
				<div class="sheet" style:aspect-ratio="{data.page.width} / {data.page.height}">
					<img src={fileHref(id, data.page.image)} alt="Page {number} of the PDF" />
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
				<p class="planned">This page is not shown. {data.page.reason}</p>
			{/if}
		</section>

		<section aria-labelledby="read" class="blocks">
			<h2 id="read">Read from this page</h2>
			<p class="muted small">Each leads to its place in the manual.</p>
			<ul>
				{#each blocks as block (block.annotation.block_id)}
					<li
						class={{ active: active === block.annotation.block_id }}
						onpointerenter={() => (hovered = block.annotation.block_id)}
						onpointerleave={() => (hovered = null)}
						{@attach reveal(block.annotation.block_id)}
					>
						<a href={blockHref(block.annotation.block_id)}>
							<span class="eyebrow">
								{typeLabel(
									typeof block.annotation.data.severity === 'string'
										? block.annotation.data.severity
										: block.annotation.type
								)}
							</span>
							<span class="words">{blockName(block.annotation, block.content)}</span>
						</a>
					</li>
				{:else}
					<li class="muted">Nothing was read from this page.</li>
				{/each}
			</ul>
		</section>
	</div>
</div>

<style>
	h1 {
		margin: 0;
		font-size: 1.375rem;
	}

	form {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	input {
		width: 5rem;
	}

	.source {
		display: grid;
		grid-template-columns: minmax(0, 1.5fr) minmax(16rem, 1fr);
		gap: 2rem;
		align-items: start;
	}

	.original {
		position: sticky;
		top: 1rem;
	}

	.sheet {
		position: relative;
		max-height: calc(100vh - 2rem);
		margin: 0 auto;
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

	.blocks h2 {
		margin: 0;
		font-size: 1rem;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		border-bottom: 1px solid var(--line);
	}

	li a {
		display: block;
		padding: 0.375rem 0.5rem;
		color: inherit;
		text-decoration: none;
		font-size: 0.875rem;
	}

	li.active {
		background: var(--mark);
	}

	.eyebrow {
		display: block;
		margin: 0;
		font-size: 0.6875rem;
	}

	.words {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		overflow-wrap: anywhere;
	}

	@media (max-width: 50rem) {
		.source {
			grid-template-columns: minmax(0, 1fr);
		}

		.original {
			position: static;
		}

		.sheet {
			max-height: none;
		}
	}
</style>
