<script lang="ts">
	import { resolve } from '$app/paths';
	import Contents from '#lib/components/Contents.svelte';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Recents from '#lib/components/Recents.svelte';
	import {
		familyLabel,
		manualHref,
		manualName,
		plural,
		readHref,
		sourcePageHref,
		TRUST
	} from '#lib/manual.ts';
	import { visit } from '#lib/state/recents.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const document = $derived(data.manual.document);
	const trust = $derived(TRUST[data.trust] ?? { label: data.trust, meaning: '' });
	const shown = (type: string) => data.shown[type] ?? 0;

	/** The ways into the manual. It only has the ones it has content for. */
	const doors = $derived(
		[
			{
				n: shown('section'),
				label: shown('section') === 1 ? 'section' : 'sections',
				about: 'Read it by its own headings',
				href: resolve('/manuals/[id]/read', { id })
			},
			{
				n: shown('figure'),
				label: shown('figure') === 1 ? 'figure' : 'figures',
				about:
					shown('callout') > 0 ? 'Drawings with their callouts linked to parts' : 'Drawings and diagrams',
				href: resolve('/manuals/[id]/figures', { id })
			},
			{
				n: shown('part_row'),
				label: 'parts',
				about: 'Every parts-list row, by figure',
				href: resolve('/manuals/[id]/parts', { id })
			},
			{
				n: shown('table'),
				label: shown('table') === 1 ? 'table' : 'tables',
				about: 'Schedules, ratings and other tables',
				href: resolve('/manuals/[id]/tables', { id })
			},
			{
				n: shown('notice'),
				label: 'warnings and notes',
				about: 'Each with the section it governs',
				href: resolve('/manuals/[id]/notices', { id })
			}
		].filter((door) => door.n > 0)
	);

	$effect(() => {
		visit({
			href: manualHref(id),
			title: manualName(data.manual),
			detail: familyLabel(data.manual),
			kind: 'manual',
			manualId: id
		});
	});
</script>

<svelte:head><title>{manualName(data.manual)} · Foldout</title></svelte:head>

<div class="page cover">
	<div class="front">
		<p class="eyebrow">{familyLabel(data.manual)}</p>
		<h1>{document.title}</h1>

		<ul class="chips">
			{#each document.identifiers as { system, value } (system)}
				<li class="chip"><span>{system}</span> <strong class="mono">{value}</strong></li>
			{/each}
			<li class="chip">Revision {document.revision_label ?? document.revision}</li>
			<li class="chip" title={trust.meaning}>{trust.label}</li>
		</ul>

		{#if document.equipment?.length}
			<div class="covers">
				<p class="eyebrow">Equipment covered</p>
				<ul>
					{#each document.equipment as { model, description, nsn } (model)}
						<li>
							<strong>{model}</strong>
							<span>{description}</span>
							{#if nsn}<span class="muted small">NSN <span class="mono">{nsn}</span></span>{/if}
						</li>
					{/each}
				</ul>
			</div>
		{/if}

		<p class="actions">
			{#if data.firstUnit}
				<a class="field primary" href={readHref(id, data.firstUnit)}>Start reading</a>
			{/if}
			<CopyLink class="field" label="Copy link to share" />
			<span class="muted small">Anyone with the link can open this manual.</span>
		</p>
	</div>

	<ul class="doors">
		{#each doors as door (door.label)}
			<li>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="card" href={door.href}>
					<span class="n">{door.n.toLocaleString('en')}</span>
					<strong>{door.label}</strong>
					<span class="muted small">{door.about}</span>
				</a>
			</li>
		{/each}
	</ul>

	<Recents manualId={id} limit={3} heading="Where you were in this manual" />

	<div class="body">
		<section aria-labelledby="contents">
			<h2 id="contents">Contents</h2>
			{#if data.units.length > 0}
				<div class="contents">
					<Contents manualId={id} units={data.units} all={data.units.length <= 14} />
				</div>
			{:else}
				<p class="muted">No headings were found in this manual.</p>
			{/if}
		</section>

		<aside aria-label="About this manual">
			<h2>About</h2>
			<dl class="facts small">
				{#if document.publisher}
					<dt>Publisher</dt>
					<dd>{document.publisher}</dd>
				{/if}
				<dt>Revision</dt>
				<dd>{document.revision_label ?? document.revision}</dd>
				<dt>Parse</dt>
				<dd>{trust.label}. {trust.meaning}</dd>
				{#if document.rights.distribution_statement}
					<dt>Distribution</dt>
					<dd>{document.rights.distribution_statement}</dd>
				{/if}
				<dt>Source</dt>
				<dd>
					A PDF of {plural(document.source.page_count, 'page')}.
					<a href={sourcePageHref(id, 1)}>Browse its pages</a>
				</dd>
			</dl>
			<p class="small">
				<a href={resolve('/manuals/[id]/details', { id })}>
					Details, revisions, access and activity
				</a>
			</p>
		</aside>
	</div>
</div>

<style>
	.front {
		max-width: 52rem;
		padding-top: 0.5rem;
	}

	h1 {
		margin-bottom: 0.875rem;
		font-size: 1.625rem;
	}

	.chip strong {
		color: var(--ink);
		font-weight: 600;
	}

	.covers {
		margin-top: 1.25rem;
	}

	.covers ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.covers li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.75rem;
		align-items: baseline;
		padding: 0.125rem 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: 0.5rem 0.75rem;
		margin: 1.5rem 0 0;
	}

	.doors {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
		gap: 0.75rem;
		margin: 2rem 0 0;
		padding: 0;
		list-style: none;
	}

	.doors .card {
		display: grid;
		height: 100%;
		align-content: start;
	}

	.n {
		font-size: 1.5rem;
		font-weight: 700;
		line-height: 1.2;
		font-variant-numeric: tabular-nums;
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(15rem, 20rem);
		gap: 0 3.5rem;
		align-items: start;
	}

	.contents {
		columns: 20rem;
		column-gap: 2rem;
		font-size: 0.9375rem;
		line-height: 1.35;
	}

	.contents :global(ol > li) {
		break-inside: avoid;
	}

	.facts {
		grid-template-columns: minmax(0, 1fr);
		gap: 0;
	}

	.facts dd {
		margin-bottom: 0.625rem;
	}

	aside p {
		margin-top: 0.5rem;
	}

	@media (max-width: 56rem) {
		.body {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
