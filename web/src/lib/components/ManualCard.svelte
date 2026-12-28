<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { fileHref } from '#lib/blocks.ts';
	import Drawing from '#lib/components/Drawing.svelte';
	import { count, familyLabel, manualHref, manualName, plural } from '#lib/manual.ts';
	import type { Cover, ManualSummary } from '#lib/types.ts';

	/**
	 * A manual as the home page shows it: what it is, what it covers and what is in it. It leads
	 * with a few of its drawings, or with its number when it has none to show.
	 */
	let { manual, covers = [] }: { manual: ManualSummary; covers?: Cover[] } = $props();

	const document = $derived(manual.document);
	const contents = $derived(
		[
			['section', 'section'],
			['figure', 'figure'],
			['part_row', 'part'],
			['table', 'table']
		]
			.map(([type, word]) => [count(manual, type), word] as const)
			.filter(([n]) => n > 0)
			.map(([n, word]) => plural(n, word))
	);
</script>

<Card.Root class="card manual-card" href={manualHref(manual.id)}>
	{#if covers.length > 0}
		<span class="lead drawings" aria-hidden="true">
			{#each covers as { image, viewBox, crop } (image)}
				<span><Drawing src={fileHref(manual.id, image)} full={viewBox} {crop} /></span>
			{/each}
		</span>
	{:else if document.identifiers[0]}
		<span class="lead number" aria-hidden="true">
			<span>{document.identifiers[0].system}</span>
			<strong>{document.identifiers[0].value}</strong>
		</span>
	{/if}
	<p class="eyebrow">{familyLabel(manual)}</p>
	<h3>{manualName(manual)}</h3>
	{#if document.short_title}<p class="muted small full">{document.title}</p>{/if}
	<p class="ids">
		{#each document.identifiers as { system, value } (system)}
			<span>{system} {value}</span>
		{/each}
	</p>
	{#if document.equipment?.length}
		<p class="small">
			<span class="muted">Covers</span>
			{document.equipment.map((e) => e.model).join(', ')}
		</p>
	{/if}
	<p class="muted small foot">
		{document.revision_label ?? document.revision} · {contents.join(' · ')}
	</p>
</Card.Root>

<style>
	:global(.card.manual-card) {
		display: flex;
		flex-direction: column;
		overflow: hidden;
	}

	/* The band at the top of the card, from edge to edge. */
	.lead {
		height: 9.25rem;
		margin: calc(-1 * var(--fo-space-4)) calc(-1 * var(--fo-space-4)) var(--fo-space-4);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	.drawings {
		display: grid;
		grid-template-columns: repeat(3, minmax(0, 1fr));
		gap: var(--fo-space-2);
		padding: var(--fo-space-2);
		background: var(--fo-color-paper);
	}

	.drawings > span {
		display: grid;
		place-items: center;
		min-height: 0;
		overflow: hidden;
	}

	.number {
		display: flex;
		flex-direction: column;
		justify-content: space-between;
		padding: var(--fo-space-4) var(--fo-space-5);
		background: var(--fo-color-sunken);
		color: var(--fo-color-muted);
		font-family: var(--fo-font-mono);
		font-size: var(--fo-font-size-sm);
		text-transform: uppercase;
	}

	.number strong {
		color: var(--fo-color-ink);
		font-size: 2rem;
		letter-spacing: -0.03em;
		line-height: 1.1;
		overflow-wrap: anywhere;
	}

	h3 {
		margin: 0 0 var(--fo-space-1);
	}

	p {
		margin: 0 0 var(--fo-space-2);
	}

	.ids {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-4);
		color: var(--fo-color-muted);
		font: var(--fo-font-size-xs) / var(--fo-line-height-body) var(--fo-font-mono);
	}

	.full {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.foot {
		margin: auto 0 0;
		padding-top: var(--fo-space-2);
	}
</style>
