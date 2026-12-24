<script lang="ts">
	import { page } from '$app/state';
	import { assemblyPlaces, awayFromAssembly } from '#lib/assembly.ts';
	import { fileHref } from '#lib/blocks.ts';
	import PartName from '#lib/components/PartName.svelte';
	import AddToJob from '#lib/components/AddToJob.svelte';
	import { drawingCrop } from '#lib/figures.ts';
	import { partFromBlock } from '#lib/jobs.ts';
	import { figureHref, manualName, partHref, readHref } from '#lib/manual.ts';
	import { smrHint } from '#lib/smr.ts';
	import { visit } from '#lib/state/recents.svelte.ts';
	import { showSource } from '#lib/state/ui.svelte.ts';
	import type { Annotation, Bbox, CalloutData } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	const figure = $derived(data.figure.annotation.data);
	const sheet = $derived(data.sheet.annotation.data);
	/** What is in sight: the drawing and everything that points into it, without the page around it. */
	const crop = $derived(
		drawingCrop(sheet.image, sheet.view_box, data.sheet.annotation.anchor.bbox, [
			...data.callouts.map((c) => c.annotation.anchor.bbox),
			...data.callouts.flatMap((c) =>
				c.annotation.data.targets.map(({ point: [x, y] }): Bbox => [x, y, x, y])
			)
		])
	);
	const width = $derived(crop[2] - crop[0]);
	const height = $derived(crop[3] - crop[1]);
	const ratio = $derived(width / height);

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

	/** How the figure's parts go together, from every row, also those of other sheets. */
	const assembled = $derived(assemblyPlaces(params.id, data.part_rows));
	const away = $derived(
		awayFromAssembly(
			rows.map(({ annotation: { block_id: id } }) => ({ id, partOf: assembled.get(id)!.partOf }))
		)
	);

	function pick(ids: string[], scroll = false) {
		const same = ids.length === picked.length && ids.every((id) => picked.includes(id));
		picked = same ? [] : ids;
		if (scroll && !same && ids[0]) {
			document.getElementById(ids[0])?.scrollIntoView({ block: 'nearest' });
		}
	}

	/** The unit of the reader that the figure is printed in. */
	const inUnit = $derived(data.units.find((u) => u.key === data.figures[position]?.unit));

	function openSource() {
		showSource({
			manualId: params.id,
			page: data.sheet.annotation.anchor.page,
			regions: [data.sheet.annotation.anchor],
			label: `Figure ${figure.figure}`
		});
	}

	$effect(() => {
		visit({
			href: figureHref(params.id, figure.figure, sheet.sheet),
			title: `Figure ${figure.figure}. ${figure.title}`,
			detail: manualName(data.manual),
			kind: 'figure',
			manualId: params.id
		});
	});
</script>

<svelte:head>
	<title
		>Figure {figure.figure}, sheet {sheet.sheet}. {figure.title} · {manualName(data.manual)}</title
	>
</svelte:head>

<div class="page wide">
	<div class="head">
		<div>
			<p class="eyebrow mono">
				Figure {figure.figure}
				{#if inUnit}
					· <a href={readHref(params.id, inUnit.key, data.figure.annotation.block_id)}
						>{inUnit.eyebrow || inUnit.title}</a
					>
				{/if}
				· <button onclick={openSource}>Source page {data.sheet.annotation.anchor.page}</button>
			</p>
			<h1>{figure.title}</h1>
		</div>
		<div class="ways">
			<AddToJob
				class="field"
				pin={{
					id: data.figure.annotation.block_id,
					manualId: params.id,
					kind: 'figure',
					title: `Figure ${figure.figure}. ${figure.title}`,
					page: data.sheet.annotation.anchor.page,
					href: figureHref(params.id, figure.figure, sheet.sheet)
				}}
			/>
			{#if sheet.sheets > 1}
				<nav class="sheets" aria-label="Sheets">
					<span class="eyebrow">Sheet</span>
					<ol>
						{#each { length: sheet.sheets }, i (i)}
							<li>
								<a
									href={figureHref(params.id, params.figure, i + 1)}
									aria-label="Sheet {i + 1}"
									aria-current={sheet.sheet === i + 1 ? 'page' : undefined}
								>
									{i + 1}
								</a>
							</li>
						{/each}
					</ol>
				</nav>
			{/if}
			{#if previous || next}
				<nav class="turn" aria-label="Figures">
					{#if previous}
						<a href={figureHref(params.id, previous.figure)} rel="prev">‹ Figure {previous.figure}</a>
					{/if}
					{#if next}
						<a href={figureHref(params.id, next.figure)} rel="next">Figure {next.figure} ›</a>
					{/if}
				</nav>
			{/if}
		</div>
	</div>

	<div class={['panes', { alone: data.part_rows.length === 0 }]}>
		<div class="drawing" style:--ratio={ratio}>
			<div class="fit">
				{#if sheet.image}
					<img
						src={fileHref(params.id, sheet.image)}
						alt={data.sheet.content?.text}
						style:width="{((sheet.view_box[2] - sheet.view_box[0]) / width) * 100}%"
						style:height="{((sheet.view_box[3] - sheet.view_box[1]) / height) * 100}%"
						style:left="{((sheet.view_box[0] - crop[0]) / width) * 100}%"
						style:top="{((sheet.view_box[1] - crop[1]) / height) * 100}%"
					/>
				{:else}
					<p class="withheld">This drawing is withheld from the open library.</p>
				{/if}
				<svg
					class="on-paper"
					viewBox="{crop[0]} {crop[1]} {width} {height}"
					role="group"
					aria-label="Callouts"
				>
					{#each data.callouts as { annotation, content } (annotation.block_id)}
						{const [left, top, right, bottom] = $derived(annotation.anchor.bbox)}
						{const targets = $derived(rowsOf(annotation))}
						<g
							role="button"
							tabindex="0"
							aria-label="Callout {content?.text}"
							class={{
								lit: targets.some((id) => active.has(id)),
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
								<circle cx={x} cy={y} r="4" />
							{/each}
							<rect
								x={left - 3}
								y={top - 3}
								width={right - left + 6}
								height={bottom - top + 6}
							/>
						</g>
					{/each}
				</svg>
			</div>
		</div>

		{#if data.part_rows.length > 0}
			<section class="parts" aria-labelledby="parts">
				<header>
					<h2 id="parts">
						{rows.length}
						{rows.length === 1 ? 'part' : 'parts'}
						{sheet.sheets > 1 ? (showAll ? 'on every sheet' : 'on this sheet') : 'on this figure'}
					</h2>
					{#if sheet.sheets > 1}
						<label>
							<input type="checkbox" bind:checked={showAll} />
							Every sheet
						</label>
					{/if}
				</header>
				<div class="scroll">
					<table class="grid">
						<thead>
							<tr>
								<th class="item">Item</th>
								<th>Part number</th>
								<th>Description</th>
								<th class="qty">Qty</th>
								<th class="job">Job</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as row (row.annotation.block_id)}
								{const { annotation, content } = $derived(row)}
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
									<td class="mono">{annotation.data.item}</td>
									<td class="mono">
										<a
											href={partHref(annotation.data.part_number)}
											onclick={(e) => e.stopPropagation()}
										>
											{annotation.data.part_number}
										</a>
									</td>
									<td>
										<PartName
											description={content?.fields?.description ?? content?.text ?? ''}
											indent={annotation.data.indent}
											usableOn={annotation.data.usable_on}
											hint={smrHint(annotation.data.smr)}
											{...assembled.get(id)}
											away={away.has(id)}
										/>
									</td>
									<td class="mono qty">{annotation.data.quantity ?? ''}</td>
									<td class="job">
										<AddToJob
											compact
											part={partFromBlock(
												row,
												// A row from another sheet is found by its lasting address.
												onSheet.has(id)
													? `${figureHref(params.id, figure.figure, sheet.sheet)}?part=${id}`
													: ''
											)}
										/>
									</td>
								</tr>
							{:else}
								<tr><td colspan="5">No parts are linked to this sheet.</td></tr>
							{/each}
						</tbody>
					</table>
				</div>
				<footer>
					<p>
						{#if unmatched.length > 0}
							Callouts with no matching part:
							{unmatched.map((c) => c.content?.text).join(', ')}.
						{:else}
							Point at a callout or a row to see the other.
						{/if}
					</p>
					<button onclick={openSource}>
						View on source page {data.sheet.annotation.anchor.page}
					</button>
				</footer>
			</section>
		{/if}
	</div>
</div>

<style>
	.head {
		display: flex;
		flex-wrap: wrap;
		align-items: end;
		justify-content: space-between;
		gap: var(--fo-space-3) var(--fo-space-8);
		margin-bottom: var(--fo-space-4);
	}

	h1 {
		margin: 0;
	}

	.eyebrow.mono {
		font-weight: var(--fo-font-weight-regular);
		font-size: var(--fo-font-size-label);
	}

	.eyebrow button {
		padding: 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		letter-spacing: inherit;
		text-transform: inherit;
		cursor: pointer;
	}

	.eyebrow a {
		text-decoration: none;
	}

	.eyebrow :is(a, button):hover {
		color: var(--fo-color-ink);
		text-decoration: underline;
	}

	.ways,
	.turn,
	.sheets {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2) var(--fo-space-7);
		font-size: var(--fo-font-size-md);
	}

	.turn {
		gap: var(--fo-space-4);
	}

	.turn a {
		text-decoration: none;
		white-space: nowrap;
	}

	.turn a:hover {
		text-decoration: underline;
	}

	.sheets {
		gap: var(--fo-space-2) var(--fo-space-4);
	}

	.sheets .eyebrow {
		margin: 0;
	}

	/* One switch with a cell for each sheet. It wraps when a figure has many. */
	.sheets ol {
		display: flex;
		flex-wrap: wrap;
		margin: 0;
		padding: 0 1px 1px 0;
		list-style: none;
	}

	.sheets li {
		margin: 0 -1px -1px 0;
	}

	.sheets li a {
		display: grid;
		place-items: center;
		min-width: 1.875rem;
		height: 1.75rem;
		padding: 0 var(--fo-space-2);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		font: var(--fo-font-size-sm) var(--fo-font-mono);
		text-decoration: none;
	}

	.sheets li a:hover {
		background: var(--fo-color-sunken);
		text-decoration: underline;
	}

	.sheets li a[aria-current] {
		background: var(--fo-color-focus);
		color: var(--fo-color-ground);
		font-weight: var(--fo-font-weight-medium);
	}

	/* The drawing and its parts are two panes that fill the window, each scrolling by itself. */
	.panes {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(22rem, 36%);
		grid-template-rows: minmax(0, 1fr);
		gap: var(--fo-space-5);
		height: max(28rem, calc(100dvh - 14rem));
	}

	.panes.alone {
		grid-template-columns: minmax(0, 1fr);
	}

	:global(main:has(.panes)) {
		padding-bottom: var(--fo-space-6);
	}

	.drawing {
		container-type: size;
		display: grid;
		place-items: center;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-paper);
		color: var(--fo-color-on-paper);
	}

	/* As large as the pane allows, whatever the drawing's shape. */
	.fit {
		position: relative;
		width: min(100cqw, 100cqh * var(--ratio));
		aspect-ratio: var(--ratio);
		overflow: hidden;
	}

	.fit img {
		position: absolute;
		max-width: none;
		mix-blend-mode: multiply;
	}

	.fit svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.withheld {
		padding: var(--fo-space-6);
		text-align: center;
	}

	g {
		cursor: pointer;
		outline: none;
	}

	g rect {
		pointer-events: all;
	}

	g circle {
		pointer-events: none;
	}

	.unmatched rect {
		stroke: var(--fo-color-on-paper);
		stroke-dasharray: 3 2;
	}

	g:focus-visible rect {
		stroke: var(--fo-color-on-paper);
		stroke-width: 2.5;
	}

	.parts {
		display: flex;
		flex-direction: column;
		min-width: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
	}

	.parts header,
	.parts footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--fo-space-1) var(--fo-space-4);
		padding: var(--fo-space-3) var(--fo-space-4);
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
	}

	.parts header {
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-edge);
	}

	.parts footer {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.parts footer p {
		margin: 0;
	}

	.parts footer button {
		padding: 0;
		border: 0;
		background: none;
		color: var(--fo-color-ink);
		font: inherit;
		text-decoration: underline 1px;
		text-underline-offset: 0.2em;
		cursor: pointer;
	}

	.parts footer button:hover {
		text-decoration-thickness: 2px;
	}

	h2 {
		margin: 0;
		color: var(--fo-color-ink);
		font-size: var(--fo-font-size-md);
	}

	label {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
		cursor: pointer;
	}

	.scroll {
		flex: 1;
		min-height: 0;
		overflow: auto;
	}

	.grid :is(th, td) {
		padding-block: 0.5625rem;
	}

	.grid :is(th, td):first-child {
		padding-left: var(--fo-space-4);
	}

	.grid :is(th, td):last-child {
		padding-right: var(--fo-space-4);
	}

	.item {
		width: 3.5rem;
	}

	.qty {
		text-align: right;
	}

	td.mono {
		white-space: nowrap;
	}

	tbody tr {
		cursor: pointer;
	}

	@container main (max-width: 56rem) {
		.panes {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
			height: auto;
		}

		.drawing {
			container-type: inline-size;
		}

		.fit {
			width: min(100cqw, 80dvh * var(--ratio));
		}

		.scroll {
			overflow: auto visible;
		}
	}

	/* Room for every column on a phone. */
	@container main (max-width: 30rem) {
		.grid :is(th, td) {
			padding-inline: var(--fo-space-1);
		}

		.grid :is(th, td):first-child {
			padding-left: var(--fo-space-3);
		}

		.grid :is(th, td):last-child {
			padding-right: var(--fo-space-3);
		}

		.item {
			width: 2.5rem;
		}

		.grid td:nth-child(3) {
			overflow-wrap: anywhere;
		}

		.grid :is(th, td).job {
			width: 2.5rem;
		}
	}
</style>
