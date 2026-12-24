<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { blockHref, fileHref, sourceHref } from '#lib/blocks.ts';
	import Breadcrumbs from '#lib/components/Breadcrumbs.svelte';
	import { figureHref, manualName } from '#lib/manual.ts';
	import type { Annotation, CalloutData } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	const figure = $derived(data.figure.annotation.data);
	const sheet = $derived(data.sheet.annotation.data);
	const viewBox = $derived.by(() => {
		const [left, top, right, bottom] = sheet.view_box;
		return `${left} ${top} ${right - left} ${bottom - top}`;
	});

	const position = $derived(data.figures.findIndex((f) => f.figure === figure.figure));
	const previous = $derived(data.figures[position - 1]);
	const next = $derived(position < 0 ? undefined : data.figures[position + 1]);

	/** A part that the address asks for, as links from a part's own page do. */
	const requested = $derived(page.url.searchParams.get('part'));

	/** The rows picked with a click, which stay lit, or else those under the pointer. */
	let picked = $derived<string[]>(requested ? [requested] : []);
	let hovered = $state<string[]>([]);
	const active = $derived(new Set(hovered.length > 0 ? hovered : picked));

	const rowsOf = (callout: Annotation<CalloutData>) =>
		callout.links.map((link) => link.target).filter((target) => target !== null);

	const onSheet = $derived(new Set(data.callouts.flatMap((c) => rowsOf(c.annotation))));
	const unmatched = $derived(data.callouts.filter((c) => rowsOf(c.annotation).length === 0));
	let showAll = $state(false);
	const rows = $derived(
		data.part_rows.filter(
			(row) =>
				showAll || onSheet.has(row.annotation.block_id) || row.annotation.block_id === requested
		)
	);

	function pick(ids: string[], scroll = false) {
		const same = ids.length === picked.length && ids.every((id) => picked.includes(id));
		picked = same ? [] : ids;
		if (scroll && !same && ids[0]) {
			document.getElementById(ids[0])?.scrollIntoView({ block: 'nearest' });
		}
	}

	const middle = (a: number, b: number) => (a + b) / 2;
</script>

<svelte:head>
	<title
		>Figure {figure.figure}, sheet {sheet.sheet}. {figure.title} · {manualName(data.manual)}</title
	>
</svelte:head>

<Breadcrumbs
	items={[
		{ label: 'Figures', href: resolve('/manuals/[id]/figures', { id: params.id }) },
		{ label: `Figure ${figure.figure}` }
	]}
/>

<div class="toolbar">
	<h1>Figure {figure.figure}. {figure.title}</h1>
	<nav aria-label="Figures">
		{#if previous}
			<a href={figureHref(params.id, previous.figure)} rel="prev">Previous figure</a>
		{/if}
		{#if next}<a href={figureHref(params.id, next.figure)} rel="next">Next figure</a>{/if}
	</nav>
</div>

<div class="toolbar">
	<nav class="sheets" aria-label="Sheets">
		{#if sheet.sheets > 1}
			Sheet
			{#each { length: sheet.sheets }, i (i)}
				<a
					href={figureHref(params.id, params.figure, i + 1)}
					aria-current={sheet.sheet === i + 1 ? 'page' : undefined}
				>
					{i + 1}
				</a>
			{/each}
		{/if}
	</nav>
	<p>
		<a href={sourceHref(data.sheet.annotation)}>
			Printed on page {data.sheet.annotation.anchor.page}
		</a>
	</p>
</div>

<div class={['layout', { alone: data.part_rows.length === 0 }]}>
	<div class="drawing">
		{#if sheet.image}
			<img src={fileHref(params.id, sheet.image)} alt={data.sheet.content?.text} />
		{:else}
			<p>This drawing is withheld.</p>
		{/if}
		<svg {viewBox} role="group" aria-label="Callouts">
			{#each data.callouts as { annotation, content } (annotation.block_id)}
				{const [left, top, right, bottom] = $derived(annotation.anchor.bbox)}
				{const targets = $derived(rowsOf(annotation))}
				<g
					role="button"
					tabindex="0"
					aria-label="Callout {content?.text}"
					class={{
						active: targets.some((id) => active.has(id)),
						unmatched: targets.length === 0
					}}
					onpointerenter={() => (hovered = targets)}
					onpointerleave={() => (hovered = [])}
					onfocus={() => (hovered = targets)}
					onblur={() => (hovered = [])}
					onclick={() => pick(targets, true)}
					onkeydown={(event) => {
						if (event.key !== 'Enter' && event.key !== ' ') return;
						event.preventDefault();
						pick(targets, true);
					}}
				>
					{#each annotation.data.targets as { point: [x, y] }, i (i)}
						<line x1={middle(left, right)} y1={middle(top, bottom)} x2={x} y2={y} />
						<circle cx={x} cy={y} r="4" />
					{/each}
					<rect
						x={left - 3}
						y={top - 3}
						width={right - left + 6}
						height={bottom - top + 6}
						rx="3"
					/>
				</g>
			{/each}
		</svg>
	</div>

	{#if data.part_rows.length > 0}
		<div class="parts">
			<label>
				<input type="checkbox" bind:checked={showAll} />
				Show parts from every sheet
			</label>
			<div class="scroll">
				<table class="grid">
					<thead>
						<tr><th>Item</th><th>Part number</th><th>Description</th><th>Qty</th></tr>
					</thead>
					<tbody>
						{#each rows as { annotation, content } (annotation.block_id)}
							{const id = $derived(annotation.block_id)}
							<tr
								{id}
								{@attach (row) => {
									if (id === requested) row.scrollIntoView({ block: 'nearest' });
								}}
								class={{ active: active.has(id) }}
								onpointerenter={() => (hovered = [id])}
								onpointerleave={() => (hovered = [])}
								onclick={() => pick([id])}
							>
								<td>{annotation.data.item}</td>
								<td class="mono">
									<a href={blockHref(id)}>{annotation.data.part_number}</a>
								</td>
								<td style:padding-left="{0.5 + annotation.data.indent}rem">
									{content?.fields?.description ?? content?.text}
									{#if annotation.data.usable_on}
										<span class="muted">({annotation.data.usable_on.join(', ')})</span>
									{/if}
								</td>
								<td>{annotation.data.quantity ?? ''}</td>
							</tr>
						{:else}
							<tr><td colspan="4">No parts are linked to this sheet.</td></tr>
						{/each}
					</tbody>
				</table>
			</div>
			{#if unmatched.length > 0}
				<p>
					Callouts with no matching part:
					{unmatched.map((c) => c.content?.text).join(', ')}
				</p>
			{/if}
		</div>
	{/if}
</div>

<style>
	h1 {
		font-size: 1.375rem;
	}

	.sheets a {
		min-width: 2rem;
		padding: 0.25rem;
		text-align: center;
		border-radius: 4px;
	}

	.sheets a[aria-current] {
		background: var(--accent);
		color: var(--bg);
		text-decoration: none;
	}

	.layout {
		display: grid;
		grid-template-columns: minmax(0, 1.1fr) minmax(0, 1fr);
		gap: 1.5rem;
		align-items: start;
	}

	.layout.alone {
		grid-template-columns: minmax(0, 52rem);
	}

	.drawing {
		position: relative;
		border: 1px solid var(--line);
		background: #fff;
	}

	.drawing img {
		display: block;
		width: 100%;
	}

	.drawing svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	g {
		cursor: pointer;
		outline: none;
	}

	rect {
		fill: rgb(31 98 119 / 0.08);
	}

	.unmatched rect {
		stroke: #b3261e;
		stroke-dasharray: 3 2;
	}

	line,
	circle {
		visibility: hidden;
		stroke: #d9480f;
		stroke-width: 1.5;
		fill: none;
		pointer-events: none;
	}

	g.active line,
	g.active circle,
	g:focus-visible line,
	g:focus-visible circle {
		visibility: visible;
	}

	g.active rect,
	g:focus-visible rect {
		fill: rgb(217 72 15 / 0.2);
		stroke: #d9480f;
	}

	.scroll {
		max-height: 75vh;
		margin-top: 0.75rem;
		overflow: auto;
		border: 1px solid var(--line);
	}

	tbody tr {
		cursor: pointer;
	}

	tr.active {
		background: var(--mark);
	}

	@media (max-width: 50rem) {
		.layout {
			grid-template-columns: 1fr;
		}
	}
</style>
