<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import CommonParts from '#lib/components/CommonParts.svelte';
	import { connectionsHref, missing, type Publication } from '#lib/connections.ts';
	import { count, manualHref, manualName, plural } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const chosen = $derived(data.chosen);
	const catalogs = $derived(data.manuals.filter((manual) => count(manual, 'part_row') > 0));
	const absent = $derived(missing(data.publications));
	const held = $derived(data.publications.filter((p) => p.manual));

	/** "2 passages in Facility equipment maintenance". */
	function citedIn({ passages, manuals, citations }: Publication): string {
		if (chosen) return plural(passages, 'passage');
		const where = manuals === 1 ? citations[0].manual_title : plural(manuals, 'manual');
		return `${plural(passages, 'passage')} in ${where}`;
	}
</script>

<svelte:head>
	<title>Connections{chosen ? ` · ${manualName(chosen)}` : ''} · Foldout</title>
</svelte:head>

<div class="page">
	<div class="toolbar">
		<h1>Connections</h1>
		<Label class="small">
			<span class="muted">Show</span>
			<NativeSelect
			
				value={chosen?.id ?? ''}
				onchange={(event) => goto(connectionsHref(event.currentTarget.value))}
			>
				<NativeSelectOption value="">All manuals</NativeSelectOption>
				{#each data.manuals as manual (manual.id)}
					<NativeSelectOption value={manual.id}>{manualName(manual)}</NativeSelectOption>
				{/each}
			</NativeSelect>
		</Label>
	</div>

	<section aria-labelledby="shared">
		<h2 id="shared">Parts shared between manuals</h2>
		{#if data.shared.total > 0}
			<p class="muted small">
				{plural(data.shared.total, 'part number')}
				{data.shared.total === 1 ? 'is' : 'are'} listed in more than one manual.
			</p>
			<CommonParts parts={data.shared.parts} byManual />
		{:else}
			<div class="planned small">
				{#if chosen && count(chosen, 'part_row') === 0}
					<p><strong>This manual has no parts list</strong>, so it has no parts to share.</p>
				{:else if catalogs.length < 2}
					<p>
						<strong>Nothing to compare yet.</strong>
						{#if catalogs.length === 1}
							Only one manual in the library, {manualName(catalogs[0])}, has a parts list.
						{:else}
							No manual in the library has a parts list.
						{/if}
					</p>
				{:else}
					<p>
						<strong>No part number is listed in
						{chosen ? 'both this manual and another' : 'more than one manual'}.</strong>
					</p>
				{/if}
			</div>
		{/if}
	</section>

	<section aria-labelledby="within">
		<h2 id="within">Parts used most within a manual</h2>
		{#each data.within as { manual, total, parts } (manual.id)}
			{#if !chosen}<h3><a href={manualHref(manual.id)}>{manualName(manual)}</a></h3>{/if}
			{#if total > 0}
				<p class="muted small">
					{plural(total, 'part number')}
					{total === 1 ? 'is' : 'are'} in more than one figure. The parts in the most figures come first.
				</p>
				<CommonParts {parts} />
				{#if parts.length < total}
					<p class="more small">
						<a href={connectionsHref(manual.id)}>See all {total.toLocaleString('en')} parts</a>
					</p>
				{/if}
			{:else}
				<p class="muted">No part number is in more than one figure of this manual.</p>
			{/if}
		{:else}
			<p class="planned small">
				{chosen ? 'This manual has no parts list.' : 'No manual in the library has a parts list.'}
			</p>
		{/each}
		{#if data.within.some(({ total }) => total > 0)}
			<p class="muted small after">
				Quantities are summed from the parts lists and are not a count for the whole machine.
			</p>
		{/if}
	</section>

	<section aria-labelledby="publications">
		<h2 id="publications">Publications cited</h2>
		{#if data.publications.length === 0}
			<p class="planned small">
				No citation of another publication was found in {chosen ? 'this manual' : 'these manuals'}.
			</p>
		{:else}
			<h3>In your library <span class="muted mono">{held.length}</span></h3>
			{#if held.length > 0}
				{@render list(held)}
			{:else}
				<p class="muted small">None of the publications cited is in the library.</p>
			{/if}

			<h3>Not in your library <span class="muted mono">{absent.length}</span></h3>
			{#if absent.length > 0}
				{@render list(absent)}
				<p class="after"><a href={resolve('/library/add')}>Add a manual</a></p>
			{:else}
				<p class="muted small">Every publication cited is in the library.</p>
			{/if}
		{/if}
		<p class="muted small after">
			Covers US military publication numbers, such as TM 5-693. Civilian standards are not included.
		</p>
	</section>
</div>

{#snippet list(publications: Publication[])}
	<ul class="cited">
		{#each publications as publication (publication.name)}
			<li>
				<details>
					<summary>
						<strong class="mono">{publication.name}</strong>
						<span class="muted small">Cited by {citedIn(publication)}</span>
					</summary>
					<ul class="rows small">
						{#each publication.citations as { block_id, page, manual_title, snippet } (block_id)}
							<li>
								<a href={resolve('/blocks/[id]', { id: block_id })}>
									{manual_title}{page ? `, page ${page}` : ''}
								</a>
								<p>
									{#each snippet as { text, hit }, i (i)}{#if hit}<mark>{text}</mark
											>{:else}{text}{/if}{/each}
								</p>
							</li>
						{/each}
					</ul>
					{#if publication.citations.length < publication.passages}
						<p class="muted small">
							These are the first {publication.citations.length} of
							{publication.passages.toLocaleString('en')} passages.
						</p>
					{/if}
				</details>
				{#if publication.manual}
					<p class="copy small">
						<a href={manualHref(publication.manual.id)}>Open {publication.manual.title}</a>
					</p>
				{/if}
			</li>
		{/each}
	</ul>
{/snippet}

<style>
	h1 {
		margin: 0;
	}

	.toolbar :global(label) {
		align-items: center;
	}

	.toolbar :global([data-slot='native-select-wrapper']) {
		max-width: 100%;
	}

	section {
		margin-top: var(--fo-space-10);
	}

	h3 .mono {
		margin-left: var(--fo-space-1);
		font-weight: var(--fo-font-weight-regular);
	}

	.after,
	.more {
		max-width: 46rem;
		margin: var(--fo-space-3) 0 0;
	}

	.cited {
		margin: 0;
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		list-style: none;
	}

	.cited > li + li {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	summary {
		padding: var(--fo-space-3) var(--fo-space-4);
		cursor: pointer;
	}

	summary:hover {
		background: var(--fo-color-sunken);
	}

	summary strong {
		margin: 0 var(--fo-space-3) 0 var(--fo-space-1);
	}

	@container main (max-width: 44rem) {
		summary span {
			display: block;
			padding-left: var(--fo-space-5);
		}
	}

	details > :not(summary) {
		margin: 0 var(--fo-space-4) var(--fo-space-3);
	}

	.rows p {
		max-width: 46rem;
		margin: var(--fo-space-1) 0 0;
		overflow-wrap: anywhere;
	}

	.copy {
		margin: 0;
		padding: 0 var(--fo-space-4) var(--fo-space-3);
	}
</style>
