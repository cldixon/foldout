<script lang="ts">
	import { count, familyLabel, manualHref, manualName, plural } from '#lib/manual.ts';
	import type { ManualSummary } from '#lib/types.ts';

	/** A manual as the home page shows it: what it is, what it covers and what is in it. */
	let { manual }: { manual: ManualSummary } = $props();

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

<a class="card" href={manualHref(manual.id)}>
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
</a>

<style>
	.card {
		display: flex;
		flex-direction: column;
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
