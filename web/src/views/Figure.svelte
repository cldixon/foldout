<script lang="ts">
	import { drawingCrop } from '#lib/figures.ts';
	import { plural } from '#lib/text.ts';
	import type { Bbox } from '#lib/types.ts';
	import { host, load, tell, TOOL } from './host.svelte.ts';
	import Panel from './Panel.svelte';
	import type { FigureView, Part } from './types.ts';

	/** A drawing whose callouts and parts light each other. */
	let { first }: { first: FigureView } = $props();

	const ZOOMS = [1, 1.5, 2.25, 3.5];

	let turned = $state<FigureView>();
	const data = $derived(turned ?? first);

	const crop = $derived(
		drawingCrop(data.image, data.view_box, data.drawn, [
			...data.callouts.map((c) => c.bbox),
			...data.callouts.flatMap((c) => c.points.map(([x, y]): Bbox => [x, y, x, y]))
		])
	);
	const width = $derived(crop[2] - crop[0]);
	const height = $derived(crop[3] - crop[1]);

	/** The numbers of the callouts that are lit. */
	let picked = $derived<string[]>(data.highlight);
	let hovered = $state<string[]>([]);
	const lit = $derived(new Set([...picked, ...hovered]));

	const itemsOf = (part: Part) =>
		data.callouts.filter((c) => c.parts.includes(part.id)).map((c) => c.item);
	const chosen = $derived(
		data.parts.filter((part) => itemsOf(part).some((item) => picked.includes(item)))
	);
	const unlisted = $derived(
		picked.filter((item) => !data.callouts.some((c) => c.item === item && c.parts.length > 0))
	);
	let all = $state(false);
	const rows = $derived(all || host.fullscreen ? data.parts : chosen);

	let zoom = $state(0);
	let turning = $state(false);
	let failed = $state('');
	let broken = $state(false);

	function pick(items: string[]) {
		const same = items.length === picked.length && items.every((item) => picked.includes(item));
		picked = same ? [] : items;
		const where = `figure ${data.figure}, sheet ${data.sheet} of ${data.manual.title}`;
		const parts = data.parts.filter((p) => itemsOf(p).some((item) => picked.includes(item)));
		const names = parts.map((p) => `${p.part_number} ${p.description} (row ${p.id})`).join('; ');
		tell(
			picked.length > 0
				? `The user is looking at ${where} and has selected item ${picked.join(', ')}: ${names || 'not in the parts list'}.`
				: `The user is looking at ${where}, with nothing selected.`
		);
	}

	async function turn(sheet: number) {
		turning = true;
		failed = '';
		try {
			const args = { manual_id: data.manual.id, figure: data.figure, sheet };
			turned = (await load(TOOL, args)) as FigureView;
			broken = false;
			zoom = 0;
			tell(`The user turned to sheet ${sheet} of figure ${data.figure} of ${data.manual.title}.`);
		} catch {
			failed = `Sheet ${sheet} could not be loaded.`;
		}
		turning = false;
	}
</script>

<Panel
	eyebrow="Figure {data.figure} · {data.manual.title} · Page {data.page}"
	title={data.title}
	url={data.url}
>
	{#snippet tools()}
		{#if data.sheets > 1}
			<div class="switch" role="group" aria-label="Sheet">
				<span class="eyebrow">Sheet</span>
				{#each { length: data.sheets }, i (i)}
					<button
						aria-label="Sheet {i + 1}"
						aria-pressed={data.sheet === i + 1}
						disabled={turning}
						onclick={() => turn(i + 1)}>{i + 1}</button
					>
				{/each}
			</div>
		{/if}
	{/snippet}

	{#if failed}<p class="said" role="alert">{failed}</p>{/if}
	<div class={['panes', { fullscreen: host.fullscreen, bare: data.parts.length === 0 }]}>
		<div class="drawing">
			{#if data.image && !broken}
				<div class={['scroll', { turning }]}>
					<div
						class="fit"
						style:--ratio={width / height}
						style:--zoom={ZOOMS[zoom]}
						role="group"
						aria-label="Callouts"
					>
						<img
							src={data.image}
							alt="Figure {data.figure}. {data.title}"
							style:width="{((data.view_box[2] - data.view_box[0]) / width) * 100}%"
							style:height="{((data.view_box[3] - data.view_box[1]) / height) * 100}%"
							style:left="{((data.view_box[0] - crop[0]) / width) * 100}%"
							style:top="{((data.view_box[1] - crop[1]) / height) * 100}%"
							onerror={() => (broken = true)}
						/>
						<svg class="on-paper" viewBox="{crop[0]} {crop[1]} {width} {height}">
							{#each data.callouts as callout, i (i)}
								{const [left, top, right, bottom] = $derived(callout.bbox)}
								<g
									role="button"
									tabindex="0"
									aria-label="Callout {callout.label}"
									aria-pressed={picked.includes(callout.item)}
									class={{ lit: lit.has(callout.item), unmatched: callout.parts.length === 0 }}
									onpointerenter={() => (hovered = [callout.item])}
									onpointerleave={() => (hovered = [])}
									onclick={() => pick([callout.item])}
									onkeydown={(event) => {
										if (event.key !== 'Enter' && event.key !== ' ') return;
										event.preventDefault();
										pick([callout.item]);
									}}
								>
									{#each callout.points as [x, y], j (j)}
										<circle cx={x} cy={y} r="4" />
									{/each}
									<!-- Room for a finger around the number. -->
									<rect
										class="touch"
										x={left - 9}
										y={top - 7}
										width={right - left + 18}
										height={bottom - top + 14}
									/>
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
				<div class="switch zoom" role="group" aria-label="Zoom">
					<button aria-label="Zoom out" disabled={zoom === 0} onclick={() => zoom--}>−</button>
					<button
						aria-label="Zoom in"
						disabled={zoom === ZOOMS.length - 1}
						onclick={() => zoom++}>+</button
					>
				</div>
			{:else}
				<p class="withheld">
					{broken ? 'The drawing could not be loaded.' : 'This drawing is not available here.'}
				</p>
			{/if}
		</div>

		{#if data.parts.length > 0}
			<div class="list">
				{#if rows.length > 0}
					<table class="grid">
						<thead>
							<tr>
								<th>Item</th>
								<th>Part</th>
								<th class="qty">Qty</th>
							</tr>
						</thead>
						<tbody>
							{#each rows as part (part.id)}
								{const items = $derived(itemsOf(part))}
								<tr
									class={{ active: chosen.includes(part) }}
									onpointerenter={() => (hovered = items)}
									onpointerleave={() => (hovered = [])}
									onclick={() => pick(items)}
								>
									<td class="mono">{part.item}</td>
									<td>
										{part.description}
										{#if part.usable_on}
											<span class="muted">({part.usable_on.join(', ')})</span>
										{/if}
										<div class="mono muted">
											{[part.part_number, ...(part.nsns ?? [])].join(' · ')}
										</div>
									</td>
									<td class="mono qty">{part.quantity ?? ''}</td>
								</tr>
							{/each}
						</tbody>
					</table>
				{/if}
				{#if unlisted.length > 0}
					<p class="said">Item {unlisted.join(', ')} is not matched to a part on this sheet.</p>
				{/if}
				{#if !host.fullscreen}
					<p class="said">
						{#if picked.length === 0 && !all}Pick a number on the drawing to see its part.{/if}
						<button class="quiet" onclick={() => (all = !all)}>
							{all ? 'Show only what is picked' : `List all ${plural(data.parts.length, 'part')}`}
						</button>
					</p>
				{/if}
			</div>
		{/if}
	</div>
</Panel>

<style>
	.switch {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
	}

	.switch .eyebrow {
		margin: 0 var(--fo-space-3) 0 0;
	}

	.switch button {
		min-width: 2.25rem;
		height: 2.25rem;
		margin-right: -1px;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		font: var(--fo-font-size-sm) var(--fo-font-mono);
		cursor: pointer;
	}

	.switch button:hover:enabled {
		background: var(--fo-color-sunken);
	}

	.switch button[aria-pressed='true'] {
		background: var(--fo-color-focus);
		color: var(--fo-color-ground);
	}

	.zoom {
		position: absolute;
		right: var(--fo-space-3);
		bottom: var(--fo-space-3);
	}

	.zoom button:disabled {
		color: var(--fo-color-muted);
		cursor: default;
	}

	.drawing {
		position: relative;
		background: var(--fo-color-paper);
		color: var(--fo-color-on-paper);
	}

	.scroll {
		display: grid;
		max-height: 30rem;
		overflow: auto;
	}

	.turning {
		opacity: var(--fo-opacity-disabled);
	}

	.fit {
		position: relative;
		width: calc(min(100%, 30rem * var(--ratio)) * var(--zoom));
		aspect-ratio: var(--ratio);
		margin: auto;
		overflow: hidden;
	}

	img {
		position: absolute;
		max-width: none;
		mix-blend-mode: multiply;
	}

	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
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

	.on-paper .touch {
		fill: none;
		stroke: none;
	}

	.unmatched rect:not(.touch) {
		stroke: var(--fo-color-on-paper);
		stroke-dasharray: 3 2;
	}

	g:focus-visible rect:not(.touch) {
		stroke: var(--fo-color-on-paper);
		stroke-width: 2.5;
	}

	.withheld {
		margin: 0;
		padding: var(--fo-space-12) var(--fo-space-4);
		text-align: center;
	}

	.list {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-edge);
	}

	.said {
		margin: 0;
		padding: var(--fo-space-2) var(--fo-space-4);
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
	}

	.said .quiet {
		margin-left: calc(-1 * var(--fo-space-1));
	}

	tbody tr {
		cursor: pointer;
	}

	.grid :is(th, td):first-child {
		width: 4rem;
		padding-left: var(--fo-space-4);
	}

	.grid .qty {
		width: 4rem;
		padding-right: var(--fo-space-4);
		text-align: right;
	}

	td {
		overflow-wrap: anywhere;
	}

	@container view (min-width: 48rem) {
		.panes.fullscreen:not(.bare) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) minmax(20rem, 34%);
			height: 100%;
		}

		.fullscreen .scroll {
			container-type: size;
			height: 100%;
			max-height: none;
		}

		.fullscreen .fit {
			width: calc(min(100cqw, 100cqh * var(--ratio)) * var(--zoom));
		}

		.fullscreen .list {
			overflow: auto;
			border-top: 0;
			border-left: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		}
	}
</style>
