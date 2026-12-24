<script lang="ts">
	import Contents from '#lib/components/Contents.svelte';
	import { count, manualName, manualTabs } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const document = $derived(data.manual.document);
	const tabs = $derived(manualTabs(data.manual).slice(1));
	const counts = $derived({
		pages: document.source.page_count,
		figures: count(data.manual, 'figure'),
		parts: count(data.manual, 'part_row')
	});
</script>

<svelte:head><title>{manualName(data.manual)} · Foldout</title></svelte:head>

<div class="overview">
	<div>
		<h1>{document.title}</h1>

		<ul class="views">
			{#each tabs as { tab, label, href } (tab)}
				<li>
					<a {href}>
						<strong>{counts[tab as keyof typeof counts].toLocaleString('en')}</strong>
						{label.toLowerCase()}
					</a>
				</li>
			{/each}
		</ul>

		<h2>Contents</h2>
		{#if data.sections.length > 0}
			<Contents manualId={data.manual.id} sections={data.sections} pages />
		{:else}
			<p class="muted">No headings were found in this manual.</p>
		{/if}
	</div>

	<aside aria-label="About this manual">
		<h2>About this manual</h2>
		<dl class="facts">
			{#each document.identifiers as { system, value } (system)}
				<dt>{system}</dt>
				<dd>{value}</dd>
			{/each}
			<dt>Revision</dt>
			<dd>{document.revision_label ?? document.revision}</dd>
			{#if document.publisher}
				<dt>Publisher</dt>
				<dd>{document.publisher}</dd>
			{/if}
			{#if document.equipment?.length}
				<dt>Covers</dt>
				<dd>
					{#each document.equipment as { model, description } (model)}
						<div>{model}, {description}</div>
					{/each}
				</dd>
			{/if}
			{#if document.rights.distribution_statement}
				<dt>Distribution</dt>
				<dd>{document.rights.distribution_statement}</dd>
			{/if}
			{#if document.rights.basis}
				<dt>Rights</dt>
				<dd>{document.rights.basis}</dd>
			{/if}
		</dl>
	</aside>
</div>

<style>
	.overview {
		display: grid;
		grid-template-columns: minmax(0, 44rem) minmax(16rem, 26rem);
		gap: 1rem 4rem;
		align-items: start;
	}

	h1 {
		font-size: 1.375rem;
	}

	.views {
		display: flex;
		flex-wrap: wrap;
		gap: 0.5rem 1.5rem;
		margin: 1rem 0 0;
		padding: 0;
		list-style: none;
	}

	aside h2 {
		margin-top: 0;
	}

	aside .facts {
		font-size: 0.875rem;
	}

	@media (max-width: 60rem) {
		.overview {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
