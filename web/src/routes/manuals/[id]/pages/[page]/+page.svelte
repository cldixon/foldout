<script lang="ts">
	import { goto } from '$app/navigation';
	import { page as currentPage } from '$app/state';
	import { fileHref } from '#lib/blocks.ts';
	import BlockView from '#lib/components/BlockView.svelte';
	import Contents from '#lib/components/Contents.svelte';
	import { figureHref, manualName, pageHref, sectionPath } from '#lib/manual.ts';
	import type { Block } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const number = $derived(data.page.page);
	const count = $derived(data.manual.document.source.page_count);
	const requested = $derived(currentPage.url.searchParams.get('block'));
	let hovered = $state<string | null>(null);
	const active = $derived(hovered ?? requested);

	const path = $derived(sectionPath(data.sections, number));

	/** Null until the reader chooses: the contents then show only where there is room for them. */
	let contentsOpen = $state<boolean | null>(null);
	let contentsPane = $state<HTMLElement>();

	/** Keeps the open page's heading in sight in the contents, which scroll on their own. */
	$effect(() => {
		void number;
		const here = contentsPane?.querySelector<HTMLElement>('[aria-current]');
		if (!contentsPane || !here || contentsPane.scrollHeight <= contentsPane.clientHeight) return;
		const offset = here.getBoundingClientRect().top - contentsPane.getBoundingClientRect().top;
		contentsPane.scrollTop += offset - contentsPane.clientHeight / 3;
	});

	function toggleContents() {
		const shown = contentsPane ? getComputedStyle(contentsPane).display !== 'none' : false;
		contentsOpen = !shown;
	}

	// A drawing's callouts are listed in the figure view instead.
	const blocks = $derived(
		data.blocks.filter(
			(b) => b.annotation.type !== 'callout' || b.annotation.block_id === requested
		)
	);
	const sheets = $derived(data.blocks.filter((b) => b.annotation.type === 'figure_sheet'));

	function boxes({ annotation }: Block) {
		if (annotation.data.implied) return [];
		return [annotation.anchor, ...(annotation.continued ?? [])]
			.filter((anchor) => anchor.page === number)
			.map((anchor) => anchor.bbox);
	}

	function openPage(event: SubmitEvent & { currentTarget: HTMLFormElement }) {
		event.preventDefault();
		const page = Number(new FormData(event.currentTarget).get('page'));
		if (Number.isInteger(page) && page >= 1 && page <= count) goto(pageHref(id, page));
	}

	/** The arrow keys turn the page, unless they are being used to type or to move in a control. */
	function turnPage(event: KeyboardEvent) {
		if (event.altKey || event.ctrlKey || event.metaKey || event.shiftKey) return;
		if ((event.target as HTMLElement).closest('input, select, textarea, [role="button"]')) return;
		const to = event.key === 'ArrowLeft' ? number - 1 : event.key === 'ArrowRight' ? number + 1 : 0;
		if (to >= 1 && to <= count) goto(pageHref(id, to));
	}

	/** Brings the block that the address names into view. */
	function reveal(blockId: string) {
		return (element: HTMLElement) => {
			if (blockId === requested) element.scrollIntoView({ block: 'nearest' });
		};
	}
</script>

<svelte:head>
	<title>Page {number} · {manualName(data.manual)}</title>
</svelte:head>

<svelte:window onkeydown={turnPage} />

<div class="toolbar">
	<div>
		<button
			class="field"
			aria-expanded={contentsOpen ?? undefined}
			aria-controls="contents"
			onclick={toggleContents}
		>
			Contents
		</button>
		<span class="muted where">
			{#each path.filter((s) => s.level > 0) as section, i (section.id)}
				{#if i > 0}<span aria-hidden="true">›</span>{/if}
				<a href={pageHref(id, section.page, section.id)}>{section.label}</a>
			{/each}
		</span>
	</div>
	<nav aria-label="Pages">
		{#if number > 1}<a href={pageHref(id, number - 1)} rel="prev">Previous</a>{/if}
		<form onsubmit={openPage}>
			<label>
				Page
				<input class="field" type="number" name="page" min="1" max={count} value={number} />
			</label>
			of {count}
		</form>
		{#if number < count}<a href={pageHref(id, number + 1)} rel="next">Next</a>{/if}
	</nav>
</div>

<div class={['reader', { open: contentsOpen === true, closed: contentsOpen === false }]}>
	<nav id="contents" aria-label="Contents" bind:this={contentsPane}>
		<Contents manualId={id} sections={data.sections} current={path.map((s) => s.id)} />
	</nav>

	<section aria-label="Original page" class="original">
		{#if data.page.image}
			<div class="sheet" style:aspect-ratio="{data.page.width} / {data.page.height}">
				<img src={fileHref(id, data.page.image)} alt="Page {number} of the manual" />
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
			<p class="drawing">
				<a href={figureHref(id, String(annotation.data.figure), Number(annotation.data.sheet))}>
					Open this drawing with its parts
				</a>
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
	.where {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 0.5rem;
		font-size: 0.875rem;
	}

	.where a {
		color: inherit;
	}

	form {
		display: flex;
		align-items: center;
		gap: 0.5rem;
	}

	input {
		width: 5rem;
	}

	/* Contents, the printed page, and what was read from it. */
	.reader {
		display: grid;
		grid-template-columns: 17rem minmax(0, 1fr) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	.reader.closed {
		grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
	}

	/* The contents and the printed page stay in sight while the text beside them scrolls. */
	#contents,
	.original {
		position: sticky;
		top: 1rem;
	}

	#contents {
		max-height: calc(100vh - 2rem);
		overflow-y: auto;
		padding-right: 0.5rem;
		font-size: 0.875rem;
	}

	.closed #contents {
		display: none;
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

	.drawing {
		margin: 0 0 0.5rem;
	}

	.block {
		border-bottom: 1px solid var(--line);
	}

	.block.active {
		background: var(--mark);
	}

	/* Without room for three panes, the contents wait behind their button. */
	@media (max-width: 80rem) {
		.reader:not(.open) {
			grid-template-columns: minmax(0, 1fr) minmax(0, 1fr);
		}

		.reader:not(.open) #contents {
			display: none;
		}
	}

	@media (max-width: 50rem) {
		.reader,
		.reader.open,
		.reader.closed,
		.reader:not(.open) {
			grid-template-columns: minmax(0, 1fr);
		}

		#contents,
		.original {
			position: static;
			max-height: none;
		}

		.sheet {
			max-height: none;
		}
	}
</style>
