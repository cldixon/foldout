<script lang="ts">
	import { resolve } from '$app/paths';
	import { manualName } from '#lib/blocks.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const document = $derived(data.manual.document);
</script>

<svelte:head><title>{manualName(data.manual)} · Foldout</title></svelte:head>

<h1>{manualName(data.manual)}</h1>
<p class="title">{document.title}</p>

<dl>
	{#each document.identifiers as { system, value } (system)}
		<dt>{system}</dt>
		<dd>{value}</dd>
	{/each}
	<dt>Revision</dt>
	<dd>{document.revision_label ?? document.revision}</dd>
	{#if document.rights.distribution_statement}
		<dt>Distribution</dt>
		<dd>{document.rights.distribution_statement}</dd>
	{/if}
</dl>

<p>
	<a href={resolve('/manuals/[id]/pages/[page]', { id, page: '1' })}>
		Read all {document.source.page_count} pages
	</a>
</p>

{#if data.figures.length > 0}
	<h2>Figures and their parts</h2>
	<ol>
		{#each data.figures as { annotation } (annotation.block_id)}
			<li>
				<span class="muted">{annotation.data.figure}</span>
				<a
					href={resolve('/manuals/[id]/figures/[figure]/[sheet]', {
						id,
						figure: annotation.data.figure,
						sheet: '1'
					})}>{annotation.data.title}</a
				>
				{#if annotation.data.sheets > 1}
					<span class="muted">{annotation.data.sheets} sheets</span>
				{/if}
			</li>
		{/each}
	</ol>
{/if}

<style>
	.title {
		max-width: 48rem;
	}

	dl {
		display: grid;
		grid-template-columns: max-content 1fr;
		gap: 0.25rem 1.5rem;
	}

	dt {
		color: var(--muted);
	}

	dd {
		margin: 0;
	}

	ol {
		padding: 0;
		list-style: none;
		columns: 24rem 2;
	}

	li {
		display: flex;
		gap: 0.75rem;
		padding: 0.25rem 0;
		break-inside: avoid;
	}

	li > :first-child {
		min-width: 1.5rem;
		text-align: right;
	}
</style>
