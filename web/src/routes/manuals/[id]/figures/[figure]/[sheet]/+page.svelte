<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { tick, untrack } from 'svelte';
	import { page } from '$app/state';
	import { assemblyPlaces, awayFromAssembly } from '#lib/assembly.ts';
	import { fileHref } from '#lib/blocks.ts';
	import PartName from '#lib/components/PartName.svelte';
	import AddToJob from '#lib/components/AddToJob.svelte';
	import ZoomPan from '#lib/components/ZoomPan.svelte';
	import { drawingCrop } from '#lib/figures.ts';
	import { partFromBlock } from '#lib/jobs.ts';
	import { figureHref, manualName, partHref, readHref } from '#lib/manual.ts';
	import { smrHint } from '#lib/smr.ts';
	import { visit } from '#lib/state/recents.svelte.ts';
	import { showSource, ui } from '#lib/state/ui.svelte.ts';
	import type { Annotation, Bbox, CalloutData } from '#lib/types.ts';
	import { MAX_ZOOM, nearest, whole, type View } from '#lib/zoom.ts';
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

	/** What is in sight of the drawing. It starts whole again on another sheet. */
	let view = $derived<View>(whole(crop));
	let zoomer = $state<ReturnType<typeof ZoomPan>>();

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
		wanted = sought = '';
		if (same) return;
		if (scroll) showRow(ids[0]);
		else zoomer?.reveal(boxesOf(ids));
	}

	/** The callouts that point at any of these rows. */
	const boxesOf = (ids: string[]) =>
		data.callouts
			.filter((c) => rowsOf(c.annotation).some((id) => ids.includes(id)))
			.map((c) => c.annotation.anchor.bbox);

	let list = $state<HTMLElement>();

	/** Scrolls the parts list to a row, and only the list, so that the drawing stays in sight. */
	function showRow(id: string | undefined) {
		const row = id && document.getElementById(id);
		if (!list || !row) return;
		const pane = list.getBoundingClientRect();
		const { top, bottom } = row.getBoundingClientRect();
		const head = list.querySelector('thead')?.clientHeight ?? 0;
		if (top < pane.top + head) list.scrollTop -= pane.top + head - top;
		else if (bottom > pane.bottom) list.scrollTop += bottom - pane.bottom;
	}

	// Pointing at a row brings one of its callouts into view. It waits a moment, so that the drawing
	// doesn't lurch about while the pointer crosses the list. A callout under the pointer is in view.
	$effect(() => {
		const ids = hovered;
		if (ids.length === 0) return;
		const wait = setTimeout(() => zoomer?.glance(boxesOf(ids)), 200);
		return () => clearTimeout(wait);
	});

	/** What is typed under "Find item", and the item last looked for. */
	let wanted = $state('');
	let sought = $state('');
	const itemsOf = (item: string) => data.callouts.filter((c) => c.annotation.data.item === item);
	const found = $derived(sought ? itemsOf(sought) : []);
	const foundRow = $derived(
		sought ? data.part_rows.find((row) => row.annotation.data.item === sought) : undefined
	);
	const elsewhere = $derived(
		sought ? (data.item_sheets[sought] ?? []).filter((n) => n !== sheet.sheet) : []
	);

	function find() {
		// "007" and "p/o 7" are both item 7.
		const item = wanted.trim().toUpperCase().replace(/^P\/O\s*/, '').replace(/^0+(?=.)/, '');
		if (item === sought) return;
		sought = item;
		// The pointer may still lie on a row, which would stay lit in place of what was found.
		hovered = [];
		picked = data.part_rows
			.filter((row) => item && row.annotation.data.item === item)
			.map((row) => row.annotation.block_id);
		if (found.length > 0) {
			zoomer?.reveal(
				found.map((c) => c.annotation.anchor.bbox),
				true
			);
		}
		// A row that no sheet points at is left out of the list until asked for.
		else if (picked.length > 0 && elsewhere.length === 0) showAll = true;
		void tick().then(() => showRow(picked[0]));
	}

	// It looks as you type, once the number seems finished.
	$effect(() => {
		if (!wanted) return;
		const wait = setTimeout(find, 350);
		return () => clearTimeout(wait);
	});

	// On arriving at a sheet: the part that the address asks for, or an item looked for on the sheet
	// before, close enough to read its number.
	let searched = '';
	$effect(() => {
		const id = requested;
		const at = data.figure.annotation.block_id;
		void data.sheet;
		untrack(() => {
			if (searched !== at) wanted = sought = '';
			searched = at;
			const boxes = id ? boxesOf([id]) : found.map((c) => c.annotation.anchor.bbox);
			if (boxes.length > 0) zoomer?.reveal(boxes, true);
		});
	});

	const chosen = $derived(data.part_rows.find((row) => row.annotation.block_id === picked[0]));

	/** The drawing and its parts over the whole screen. */
	let panes = $state<HTMLElement>();
	let full = $state(false);
	let beside = $state(true);

	async function openFull() {
		if (!panes) return;
		ui.source = null;
		full = true;
		try {
			await panes.requestFullscreen();
		} catch {
			// An iPhone can't, and a page in a frame may not be let. Then it covers the page instead: a
			// popover is over everything else, wherever in the page it is.
			if (!full || !panes.showPopover) return;
			panes.popover = 'manual';
			panes.showPopover();
		}
	}

	function closeFull() {
		full = false;
		if (document.fullscreenElement) void document.exitFullscreen();
		if (panes?.popover) {
			panes.hidePopover();
			panes.popover = null;
		}
	}

	/** Another sheet of the figure, at the item that was looked for. */
	const itemHref = (n: number) =>
		figureHref(params.id, params.figure, n) +
		(foundRow ? `?part=${foundRow.annotation.block_id}` : '');

	/** The unit of the reader that the figure is printed in. */
	const inUnit = $derived(data.units.find((u) => u.key === data.figures[position]?.unit));

	function openSource() {
		// The drawer opens beside the page, which full screen would hide.
		if (full) closeFull();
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

<svelte:document
	onfullscreenchange={() => {
		if (!document.fullscreenElement) full = false;
	}}
/>
<svelte:window
	onkeydown={(event) => {
		if (full && event.key === 'Escape' && !ui.palette) closeFull();
	}}
/>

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
						<a href={figureHref(params.id, previous.figure)} rel="prev"><ChevronLeft size={14} aria-hidden="true" />Figure {previous.figure}</a>
					{/if}
					{#if next}
						<a href={figureHref(params.id, next.figure)} rel="next">Figure {next.figure}<ChevronRight size={14} aria-hidden="true" /></a>
					{/if}
				</nav>
			{/if}
		</div>
	</div>

	<div
		class={['panes', { alone: data.part_rows.length === 0 || (full && !beside), full }]}
		bind:this={panes}
	>
		<div class="drawing">
			{#if sheet.image}
				<div class="tools">
					{#if data.callouts.length > 0}
						<form
							role="search"
							onsubmit={(event) => {
								event.preventDefault();
								find();
							}}
						>
							<Label>
								Find item
								<Input
								 class="mono"
									type="text"
									inputmode="numeric"
									enterkeyhint="search"
									autocomplete="off"
									bind:value={wanted}
									oninput={() => {
										if (!wanted) find();
									}}
								/>
							</Label>
						</form>
						<p class="said" role="status">
							{#if sought && found.length === 0}
								{#if elsewhere.length > 0}
									Item {sought} is on sheet
									{#each elsewhere as n, i (n)}{i > 0 ? ', ' : ''}<a href={itemHref(n)}>{n}</a>{/each}
								{:else if foundRow}
									No callout points at item {sought}
								{:else}
									No item {sought} on this figure
								{/if}
							{:else if chosen}
								<span class="mono">{chosen.annotation.data.item}</span>
								{chosen.content?.fields?.description ?? chosen.content?.text}
							{:else if sought}
								Item {sought} has no part in the list
							{/if}
						</p>
					{/if}
					{#if full && sheet.sheets > 1}
						<nav class="buttons" aria-label="Sheets">
							<span class="mono">Sheet {sheet.sheet}/{sheet.sheets}</span>
							{#if sheet.sheet > 1}
								<Button variant="outline" size="lg"
								
									href={figureHref(params.id, params.figure, sheet.sheet - 1)}
									aria-label="Previous sheet"><ChevronLeft /></Button>
							{/if}
							{#if sheet.sheet < sheet.sheets}
								<Button variant="outline" size="lg"
								
									href={figureHref(params.id, params.figure, sheet.sheet + 1)}
									aria-label="Next sheet"><ChevronRight /></Button>
							{/if}
						</nav>
					{/if}
					<div class="buttons">
						<Button variant="outline" size="lg" type="submit"
						
							disabled={view.zoom <= 1}
							onclick={() => zoomer?.zoomBy(1 / 1.5)}
							aria-label="Zoom out"><Minus /></Button>
						<Button variant="outline" size="lg" type="submit"
						
							disabled={view.zoom >= MAX_ZOOM}
							onclick={() => zoomer?.zoomBy(1.5)}
							aria-label="Zoom in"><Plus /></Button>
						<Button variant="outline" size="lg" type="submit"
						
							disabled={view.zoom <= 1}
							onclick={() => zoomer?.reset()}
							aria-label="Fit the whole drawing">Fit</Button>
						{#if full && data.part_rows.length > 0}
							<Button variant="outline" size="lg" type="submit" aria-pressed={beside} onclick={() => (beside = !beside)}>
								Parts
							</Button>
						{/if}
						<Button variant="outline" size="lg" type="submit" onclick={() => (full ? closeFull() : openFull())}>
							{full ? 'Close' : 'Full screen'}
						</Button>
					</div>
				</div>
			{/if}
			<div class="room" style:--ratio={ratio}>
				<ZoomPan
					bind:this={zoomer}
					bind:view
					box={crop}
					alone={full}
					label="Drawing. Plus and minus zoom, 0 fits it, and the arrow keys move it."
					ontap={({ x, y, reach }, event) => {
						if ((event.target as Element).closest('g')) return;
						// Beside a number counts as on it: at this size it can be smaller than a fingertip.
						const at = nearest(
							data.callouts.map((c) => c.annotation.anchor.bbox),
							x,
							y,
							reach
						);
						if (at >= 0) pick(rowsOf(data.callouts[at].annotation), true);
					}}
				>
					{#if sheet.image}
						<img
							draggable="false"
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
								data-early
								role="button"
								tabindex="0"
								aria-label="Callout {content?.text}"
								class={{
									lit:
										targets.some((id) => active.has(id)) ||
										(sought !== '' && annotation.data.item === sought),
									unmatched: targets.length === 0
								}}
								onpointerenter={() => (hovered = targets)}
								onpointerleave={() => (hovered = [])}
								onfocus={(event) => {
									hovered = targets;
									if (event.currentTarget.matches(':focus-visible')) {
										zoomer?.reveal([annotation.anchor.bbox]);
									}
								}}
								onblur={() => (hovered = [])}
								onclick={() => pick(targets, true)}
								onkeydown={(event) => {
									if (event.key !== 'Enter' && event.key !== ' ') return;
									event.preventDefault();
									pick(targets, true);
								}}
							>
								{#each annotation.data.targets as { point: [x, y] }, i (i)}
									<circle cx={x} cy={y} r={4 / view.zoom} />
								{/each}
								<!-- The space around the number stays the same on the screen, whatever the zoom. -->
								<rect
									x={left - 3 / view.zoom}
									y={top - 3 / view.zoom}
									width={right - left + 6 / view.zoom}
									height={bottom - top + 6 / view.zoom}
								/>
							</g>
						{/each}
					</svg>
				</ZoomPan>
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
						<Label>
							<Checkbox bind:checked={showAll} />
							Every sheet
						</Label>
					{/if}
				</header>
				{#if chosen}
					{const part = $derived(chosen.annotation.data)}
					<div class="chosen" aria-live="polite">
						<div>
							<p class="eyebrow">
								Item {part.item}{part.quantity ? ` · Qty ${part.quantity}` : ''}
							</p>
							<p class="mono number">{part.part_number}</p>
							<p>{chosen.content?.fields?.description ?? chosen.content?.text ?? ''}</p>
						</div>
						{#if part.nsns.length > 0 || part.cagec}
							<dl>
								{#if part.nsns.length > 0}
									<div>
										<dt class="sr-only">Stock number</dt>
										<dd>NSN <span class="mono">{part.nsns.join(', ')}</span></dd>
									</div>
								{/if}
								{#if part.cagec}
									<div>
										<dt class="sr-only">Maker code</dt>
										<dd>CAGE <span class="mono">{part.cagec}</span></dd>
									</div>
								{/if}
							</dl>
						{/if}
						<div class="do">
							<AddToJob
								class="field primary"
								part={partFromBlock(
									chosen,
									onSheet.has(chosen.annotation.block_id)
										? `${figureHref(params.id, figure.figure, sheet.sheet)}?part=${chosen.annotation.block_id}`
										: ''
								)}
							/>
							<Button variant="outline" size="lg" href={partHref(part.part_number)}>Part details</Button>
						</div>
					</div>
				{/if}
				<div class="scroll" bind:this={list}>
					<Table.Root class="grid sheet-parts">
						<Table.Header>
							<Table.Row>
								<Table.Head class="item">Item</Table.Head>
								<Table.Head>Part number</Table.Head>
								<Table.Head>Description</Table.Head>
								<Table.Head class="qty">Qty</Table.Head>
								<Table.Head class="job">Job</Table.Head>
							</Table.Row>
						</Table.Header>
						<Table.Body>
							{#each rows as row (row.annotation.block_id)}
								{const { annotation, content } = $derived(row)}
								{const id = $derived(annotation.block_id)}
								<Table.Row
									{id}
									data-early
									{@attach (row) => {
										if (id === requested) showRow(row.id);
									}}
									class={{ active: active.has(id) }}
									onpointerenter={() => (hovered = [id])}
									onpointerleave={() => (hovered = [])}
									onclick={() => pick([id])}
								>
									<Table.Cell class="mono">{annotation.data.item}</Table.Cell>
									<Table.Cell class="mono">
										<a
											href={partHref(annotation.data.part_number)}
											onclick={(e) => e.stopPropagation()}
										>
											{annotation.data.part_number}
										</a>
									</Table.Cell>
									<Table.Cell>
										<PartName
											description={content?.fields?.description ?? content?.text ?? ''}
											indent={annotation.data.indent}
											usableOn={annotation.data.usable_on}
											hint={smrHint(annotation.data.smr)}
											{...assembled.get(id)}
											away={away.has(id)}
										/>
									</Table.Cell>
									<Table.Cell class="mono qty">{annotation.data.quantity ?? ''}</Table.Cell>
									<Table.Cell class="job">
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
									</Table.Cell>
								</Table.Row>
							{:else}
								<Table.Row><Table.Cell colspan={5}>No parts are linked to this sheet.</Table.Cell></Table.Row>
							{/each}
						</Table.Body>
					</Table.Root>
				</div>
				<footer>
					<p>
						{#if unmatched.length > 0}
							Callouts with no matching part:
							{unmatched.map((c) => c.content?.text).join(', ')}.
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


	.sheets li a {
		display: grid;
		place-items: center;
		min-width: 1.875rem;
		height: 1.75rem;
		padding: 0 var(--fo-space-2);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		border-radius: var(--fo-radius-md);
		background: var(--fo-color-surface);
		font: var(--fo-font-size-sm) var(--fo-font-mono);
		text-decoration: none;
	}

	.sheets li a:hover {
		background: var(--fo-color-sunken);
		text-decoration: underline;
	}

	.sheets li a[aria-current] {
		border-color: var(--fo-color-focus);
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
		display: flex;
		flex-direction: column;
		min-width: 0;
		overflow: hidden;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-paper);
		box-shadow: var(--fo-shadow-panel);
		color: var(--fo-color-on-paper);
	}

	.room {
		flex: 1;
		min-height: 0;
	}

	.tools {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2) var(--fo-space-4);
		padding: var(--fo-space-2) var(--fo-space-3);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
	}

	/* They move the drawing about, which only a script can do. */
	@media (scripting: none) {
		.tools {
			display: none;
		}
	}

	.tools :global(input) {
		width: 4rem;
	}

	.said {
		flex: 1 1 8rem;
		min-width: 0;
		min-height: 1lh;
		margin: 0;
		overflow: hidden;
		color: var(--fo-color-ink);
		text-overflow: ellipsis;
		white-space: nowrap;
	}

	.buttons {
		display: flex;
		align-items: center;
		margin-left: auto;
		gap: var(--fo-space-2);
	}

	.buttons :global(button) {
		display: grid;
		place-items: center;
		min-width: var(--fo-size-control);
		padding-inline: var(--fo-space-2);
		color: var(--fo-color-ink);
	}

	.buttons :global([aria-pressed='true']) {
		border-color: var(--fo-color-focus);
		background: var(--fo-color-focus);
		color: var(--fo-color-ground);
	}

	.drawing img {
		position: absolute;
		max-width: none;
		mix-blend-mode: multiply;
	}

	.drawing svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	/* A line is as thick close up as from afar. */
	.drawing svg :is(rect, circle) {
		vector-effect: non-scaling-stroke;
	}

	/* Over the whole screen, or over the whole page where that is as far as it goes. */
	.panes.full {
		position: fixed;
		inset: 0;
		z-index: 25;
		grid-template-columns: minmax(0, 1fr) minmax(20rem, 28%);
		gap: 0;
		width: 100%;
		height: 100%;
		max-width: none;
		max-height: none;
		margin: 0;
		padding: 0;
		border: 0;
		background: var(--fo-color-ground);
		color: var(--fo-color-ink);
	}

	.panes.full.alone {
		grid-template-columns: minmax(0, 1fr);
	}

	.panes.full.alone .parts {
		display: none;
	}

	.panes.full .scroll {
		overscroll-behavior: contain;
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
		overflow: hidden;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-surface);
		box-shadow: var(--fo-shadow-panel);
	}

	/* The part that is chosen, with what is needed to order it. */
	.chosen {
		display: grid;
		gap: var(--fo-space-2);
		padding: var(--fo-space-3) var(--fo-space-4);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		background: var(--fo-color-highlight-soft);
		box-shadow: inset var(--fo-border-width-marker) 0 var(--fo-color-highlight);
	}

	.chosen .eyebrow {
		margin: 0;
		color: inherit;
	}

	.chosen .number {
		font-size: var(--fo-font-size-lg);
		font-weight: var(--fo-font-weight-semibold);
		overflow-wrap: anywhere;
	}

	.chosen p {
		margin: 0;
	}

	.chosen dl {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-1) var(--fo-space-6);
		margin: 0;
		font-size: var(--fo-font-size-sm);
	}

	.chosen dd {
		margin: 0;
	}

	.chosen .do {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-2);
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
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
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

	:is(.tools, .parts) :global(label) {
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

	:global(.sheet-parts :is(th, td)) {
		padding-block: 0.5625rem;
	}

	:global(.sheet-parts :is(th, td):first-child) {
		padding-left: var(--fo-space-4);
	}

	:global(.sheet-parts :is(th, td):last-child) {
		padding-right: var(--fo-space-4);
	}

	:global(.sheet-parts .item) {
		width: 3.5rem;
	}

	:global(.sheet-parts .qty) {
		text-align: right;
	}

	:global(.sheet-parts td.mono) {
		white-space: nowrap;
	}

	:global(.sheet-parts tbody tr) {
		cursor: pointer;
	}

	@container main (max-width: 56rem) {
		.panes {
			grid-template-columns: minmax(0, 1fr);
			grid-template-rows: none;
			height: auto;
		}

		/* As tall as the drawing is at this width, and enough to look closer at a flat one. */
		.room {
			flex: none;
			aspect-ratio: var(--ratio);
			min-height: 16rem;
			max-height: 80dvh;
		}

		/* The parts are a sheet along the bottom. */
		.panes.full {
			display: flex;
			flex-direction: column;
			height: 100%;
		}

		.full .drawing {
			flex: 1;
			min-height: 0;
		}

		.full .room {
			flex: 1;
			aspect-ratio: auto;
			min-height: 0;
			max-height: none;
		}

		.full .parts {
			flex: 0 0 40%;
			min-height: 0;
		}

		.full .parts footer {
			display: none;
		}

		.scroll {
			overflow: auto visible;
		}

		.full .scroll {
			overflow: auto;
		}
	}

	/* Room for every column on a phone. */
	@container main (max-width: 30rem) {
		/* What was found gets a line of its own, which is there from the start so nothing jumps. */
		.said {
			order: 1;
			flex-basis: 100%;
		}

		.tools {
			gap: var(--fo-space-2);
		}

		.tools :global(input) {
			width: 3rem;
			padding-inline: var(--fo-space-2);
		}

		.buttons {
			gap: var(--fo-space-1);
		}

		:global(.sheet-parts :is(th, td)) {
			padding-inline: var(--fo-space-1);
		}

		:global(.sheet-parts :is(th, td):first-child) {
			padding-left: var(--fo-space-3);
		}

		:global(.sheet-parts :is(th, td):last-child) {
			padding-right: var(--fo-space-3);
		}

		:global(.sheet-parts .item) {
			width: 2.5rem;
		}

		:global(.sheet-parts td:nth-child(3)) {
			overflow-wrap: anywhere;
		}

		:global(.sheet-parts :is(th, td).job) {
			width: 2.5rem;
		}
	}
</style>
