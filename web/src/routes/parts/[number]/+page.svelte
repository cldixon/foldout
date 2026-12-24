<script lang="ts">
	import { fileHref } from '#lib/blocks.ts';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { manualHref, partHref, plural, searchHref } from '#lib/manual.ts';
	import { visit } from '#lib/state/recents.svelte.ts';
	import { showSource } from '#lib/state/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const places = $derived(data.places);
	const unique = <T,>(list: T[]) => [...new Set(list)];
	const numbers = $derived(unique(places.map((p) => p.partNumber)));
	const number = $derived(data.byStock || numbers.length !== 1 ? data.number : numbers[0]);
	const names = $derived(unique(places.map((p) => p.description)));
	const nsns = $derived(unique(places.flatMap((p) => p.nsns)));
	const makers = $derived(unique(places.map((p) => p.cagec).filter(Boolean)));
	const manuals = $derived(unique(places.map((p) => p.manualId)));
	const figures = $derived(unique(places.filter((p) => p.figure).map((p) => `${p.manualId}/${p.figure}`)));
	const models = $derived(data.equipment);
	/** The equipment it goes on: every model the manuals cover, unless the rows name only some. */
	const fits = $derived.by(() => {
		const codes = new Set(places.flatMap((p) => p.usableOn));
		const everyRowSays = places.every((p) => p.usableOn.length > 0);
		return models.filter((m) => !everyRowSays || (m.usable_on_code && codes.has(m.usable_on_code)));
	});

	/** The part of a drawing around where a callout points, in the drawing's own units. */
	function crop(picture: NonNullable<(typeof places)[number]['picture']>) {
		const [left, top, right, bottom] = picture.viewBox;
		const mark = picture.marks[0];
		const [x, y] = mark?.points[0] ?? [(left + right) / 2, (top + bottom) / 2];
		const width = Math.min(260, right - left);
		const height = Math.min(195, bottom - top);
		const cx = mark ? (x + (mark.box[0] + mark.box[2]) / 2) / 2 : x;
		const cy = mark ? (y + (mark.box[1] + mark.box[3]) / 2) / 2 : y;
		const x0 = Math.min(Math.max(cx - width / 2, left), right - width);
		const y0 = Math.min(Math.max(cy - height / 2, top), bottom - height);
		return { viewBox: `${x0} ${y0} ${width} ${height}`, left, top, w: right - left, h: bottom - top };
	}

	$effect(() => {
		if (places.length === 0) return;
		visit({
			href: partHref(data.number),
			title: number,
			detail: names[0] ?? 'Part',
			kind: 'part'
		});
	});
</script>

<svelte:head><title>{number} · Part · Foldout</title></svelte:head>

<div class="page">
	{#if places.length === 0}
		<p class="eyebrow">Part</p>
		<h1 class="mono">{data.number}</h1>
		<p class="planned">
			No parts list in the library has a row with this part number or stock number.
			<a href={searchHref(data.number)}>Search for it in the text instead</a>
		</p>
	{:else}
		<header>
			<p class="eyebrow">{data.byStock ? 'Stock number' : 'Part'}</p>
			<h1><span class="mono">{number}</span></h1>
			<p class="names">{names.join(' · ')}</p>
			<p class="muted">
				Listed {plural(places.length, 'time')} in {plural(figures.length, 'figure')} of
				{plural(manuals.length, 'manual')}.
			</p>
		</header>

		<div class="body">
			<section aria-labelledby="where">
				<h2 id="where">Where it appears</h2>
				<ul class="places">
					{#each places as place (place.id)}
						<li class="card">
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a class="picture" href={place.href} aria-label="Open figure {place.figure}">
								{#if place.picture}
									{const view = $derived(crop(place.picture))}
									<svg viewBox={view.viewBox} aria-hidden="true">
										<image
											href={fileHref(place.manualId, place.picture.image)}
											x={view.left}
											y={view.top}
											width={view.w}
											height={view.h}
										/>
										{#each place.picture.marks as { box: [left, top, right, bottom], points }, i (i)}
											{#each points as [x, y], n (n)}
												<line x1={(left + right) / 2} y1={(top + bottom) / 2} x2={x} y2={y} />
												<circle cx={x} cy={y} r="4" />
											{/each}
											<rect
												x={left - 3}
												y={top - 3}
												width={right - left + 6}
												height={bottom - top + 6}
												rx="3"
											/>
										{/each}
									</svg>
								{:else}
									<span class="muted small">
										{place.figure ? 'No callout points at this row' : 'Not on a drawing'}
									</span>
								{/if}
							</a>
							<div class="facts-of">
								<p class="eyebrow">{place.manual}</p>
								<p class="place">
									{#if place.figure}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
										<a href={place.href}>
											Figure {place.figure}{place.picture && place.sheets > 0
												? `, sheet ${place.picture.sheet}`
												: ''}
										</a>
										<span class="muted">{place.figureTitle}</span>
									{:else}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
										<a href={place.href}>{place.group || 'Parts list'}</a>
									{/if}
								</p>
								<dl>
									<div>
										<dt>Item</dt>
										<dd>{place.item}</dd>
									</div>
									<div>
										<dt>Quantity</dt>
										<dd>{place.quantity ?? 'Not given'}</dd>
									</div>
									{#if data.byStock || numbers.length > 1}
										<div>
											<dt>Part number</dt>
											<dd class="mono"><a href={partHref(place.partNumber)}>{place.partNumber}</a></dd>
										</div>
									{/if}
									{#if place.usableOn.length > 0}
										<div>
											<dt>Usable on</dt>
											<dd>
												{place.usableOn
													.map(
														(code) => models.find((m) => m.usable_on_code === code)?.model ?? code
													)
													.join(', ')}
											</dd>
										</div>
									{/if}
								</dl>
								{#if names.length > 1}<p class="small">{place.description}</p>{/if}
								{#each place.notes as note, i (i)}
									<p class="muted small">{note}</p>
								{/each}
								<p class="tools">
									<button
										class="quiet"
										onclick={() =>
											showSource({
												manualId: place.manualId,
												page: place.source[0].page,
												regions: place.source,
												label: 'This parts-list row',
												link: place.href ?? undefined
											})}
									>
										View row on source page {place.source[0].page}
									</button>
								</p>
							</div>
						</li>
					{/each}
				</ul>
			</section>

			<aside aria-label="About this part">
				<h2>Numbers</h2>
				<dl class="facts small">
					{#each numbers as n (n)}
						<dt>Part number</dt>
						<dd><span class="mono">{n}</span> {@render copyText(n)}</dd>
					{/each}
					{#each nsns as nsn (nsn)}
						<dt>Stock number</dt>
						<dd>
							<a class="mono" href={partHref(nsn)}>{nsn}</a>
							{@render copyText(nsn)}
						</dd>
					{/each}
					{#each makers as cagec (cagec)}
						<dt>Maker code</dt>
						<dd><span class="mono">{cagec}</span> <span class="muted">CAGE</span></dd>
					{/each}
				</dl>

				<h2>In manuals</h2>
				<ul class="plain small">
					{#each manuals as id (id)}
						<li><a href={manualHref(id)}>{places.find((p) => p.manualId === id)?.manual}</a></li>
					{/each}
				</ul>
				{#if fits.length > 0}
					<h2>Fits</h2>
					<ul class="plain small">
						{#each fits as model (model.model)}
							<li><strong>{model.model}</strong> <span class="muted">{model.description}</span></li>
						{/each}
					</ul>
					<p class="muted small">The equipment that the manuals listing this part cover.</p>
				{/if}
				<p class="planned small">
					{#if manuals.length < 2}
						No other manual in the library lists this part. When one does, it will show here, so you
						can see what two machines share.
					{:else}
						More than one manual lists this part.
					{/if}
				</p>

				<p class="small"><CopyLink class="field" label="Copy link to this part" /></p>
				<p class="planned small">
					<strong>Ordering and stock are not part of Foldout yet.</strong> The numbers above are what
					a supplier asks for.
				</p>
			</aside>
		</div>
	{/if}
</div>

{#snippet copyText(text: string)}
	<button
		class="quiet"
		onclick={(event) => {
			const button = event.currentTarget;
			navigator.clipboard.writeText(text).then(() => {
				button.textContent = 'Copied';
				setTimeout(() => (button.textContent = 'Copy'), 1500);
			});
		}}>Copy</button
	>
{/snippet}

<style>
	header h1 {
		margin-bottom: 0.25rem;
		font-size: 2rem;
	}

	.names {
		margin-bottom: 0.25rem;
		font-size: 1.125rem;
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(15rem, 19rem);
		gap: 0 3rem;
		align-items: start;
	}

	.places {
		display: grid;
		gap: 0.75rem;
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.places .card {
		display: grid;
		grid-template-columns: 15rem minmax(0, 1fr);
		gap: 1.25rem;
		padding: 0.75rem;
	}

	.picture {
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: #fff;
		overflow: hidden;
		text-align: center;
		text-decoration: none;
	}

	.picture:has(span) {
		background: var(--sunken);
	}

	.picture svg {
		width: 100%;
		height: 100%;
	}

	line,
	circle {
		stroke: #d9480f;
		stroke-width: 1.5;
		fill: none;
	}

	rect {
		fill: rgb(217 72 15 / 0.2);
		stroke: #d9480f;
	}

	.facts-of p {
		margin: 0 0 0.25rem;
	}

	.place {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.5rem;
		font-weight: 600;
	}

	.place .muted {
		font-weight: 400;
	}

	dl:not(.facts) {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.75rem;
		margin: 0.5rem 0;
	}

	dl:not(.facts) dt {
		color: var(--muted);
		font-size: 0.75rem;
	}

	dl:not(.facts) dd {
		margin: 0;
	}

	.tools {
		margin: 0.5rem 0 0 -0.375rem;
	}

	aside h2:first-child {
		margin-top: 2rem;
	}

	aside h2 {
		font-size: 1rem;
	}

	.plain {
		margin: 0 0 0.75rem;
		padding: 0;
		list-style: none;
	}

	aside .planned {
		margin: 0.75rem 0;
	}

	@media (max-width: 56rem) {
		.body {
			grid-template-columns: minmax(0, 1fr);
		}
	}

	@media (max-width: 36rem) {
		.places .card {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
