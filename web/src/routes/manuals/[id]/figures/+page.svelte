<script lang="ts">
	import { fileHref } from '#lib/blocks.ts';
	import Drawing from '#lib/components/Drawing.svelte';
	import { figureHref, manualName, plural } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');
	const shown = $derived(
		data.figures.filter((f) =>
			`figure ${f.figure} ${f.title}`.toLowerCase().includes(filter.trim().toLowerCase())
		)
	);
	const linked = $derived((data.shown.callout ?? 0) > 0);
</script>

<svelte:head><title>Figures · {manualName(data.manual)}</title></svelte:head>

<div class="page wide">
	<div class="toolbar">
		<div>
			<h1>Figures</h1>
			<span class="muted small" aria-live="polite">
				{shown.length === data.figures.length
					? plural(shown.length, 'figure')
					: `${shown.length} of ${data.figures.length}`}{linked
					? ', each with its callouts linked to the parts list'
					: ''}
			</span>
		</div>
		{#if data.figures.length > 8}
			<input
				class="field"
				type="search"
				aria-label="Filter figures"
				placeholder="Filter by number or title"
				bind:value={filter}
			/>
		{/if}
	</div>

	{#if data.figures.length === 0}
		<p class="planned">No figures were found in this manual.</p>
	{:else}
		<ul class="gallery">
			{#each shown as { id, figure, title, sheets, image, viewBox, crop } (id)}
				<li>
					<a href={figureHref(data.manual.id, figure)}>
						<span class="picture">
							{#if image && viewBox && crop}
								<span class="fit" style:--ratio={(crop[2] - crop[0]) / (crop[3] - crop[1])}>
									<Drawing src={fileHref(data.manual.id, image)} full={viewBox} {crop} />
								</span>
							{:else}
								<span class="muted small">Withheld</span>
							{/if}
						</span>
						<span class="eyebrow">
							Figure {figure}{sheets > 1 ? ` · ${sheets} sheets` : ''}
						</span>
						<strong>{title}</strong>
					</a>
				</li>
			{:else}
				<li class="muted">No figure matches that.</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	h1 {
		margin: 0;
	}

	.gallery {
		display: grid;
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
		gap: var(--fo-space-5) var(--fo-space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	a {
		display: grid;
		gap: 0.125rem;
		color: inherit;
		text-decoration: none;
	}

	.picture {
		display: grid;
		place-items: center;
		aspect-ratio: 4 / 3;
		margin-bottom: var(--fo-space-2);
		padding: var(--fo-space-2);
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-paper);
		overflow: hidden;
	}

	a:hover .picture {
		border-color: var(--fo-color-frame);
	}

	/* As large as fits the tile, whatever the drawing's shape. */
	.picture {
		container-type: size;
	}

	.fit {
		display: block;
		width: min(100cqw, 100cqh * var(--ratio));
	}

	.eyebrow {
		margin: 0;
	}

	strong {
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
	}
</style>
