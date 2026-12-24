<script lang="ts">
	import { resolve } from '$app/paths';
	import { count, identifiers, manualName } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const plural = (n: number, word: string) =>
		`${n.toLocaleString('en')} ${word}${n === 1 ? '' : 's'}`;
</script>

<svelte:head><title>Foldout</title></svelte:head>

<div class="narrow">
	<h1>Library</h1>
	<p class="muted">
		{plural(data.manuals.length, 'manual')}, each read into sections, tables, figures and parts that
		link back to the printed page.
	</p>

	{#if data.manuals.length === 0}
		<p class="muted">No manuals have been loaded yet.</p>
	{:else}
		<ul class="rows">
			{#each data.manuals as manual (manual.id)}
				{const figures = $derived(count(manual, 'figure'))}
				{const parts = $derived(count(manual, 'part_row'))}
				<li>
					<a class="name" href={resolve('/manuals/[id]', { id: manual.id })}>
						{manualName(manual)}
					</a>
					<div>{identifiers(manual)}</div>
					<div class="muted">
						{manual.document.revision_label ?? manual.document.revision}
						· {plural(manual.document.source.page_count, 'page')}
						{#if figures}· {plural(figures, 'figure')}{/if}
						{#if parts}· {plural(parts, 'part')}{/if}
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.rows {
		margin-top: 1.5rem;
	}

	.name {
		font-size: 1.125rem;
		font-weight: 600;
	}
</style>
