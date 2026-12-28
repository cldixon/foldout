<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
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
		scheduleHref,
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

	const tasks = $derived(data.schedule.reduce((sum, { count }) => sum + count, 0));
	/** The intervals with the most tasks, still from the shortest to the longest. */
	const common = $derived.by(() => {
		const most = [...data.schedule].sort((a, b) => b.count - a.count).slice(0, 8);
		return data.schedule.filter((interval) => most.includes(interval));
	});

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
	<div class="front on-chrome masthead">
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
				<Button size="lg" href={readHref(id, data.firstUnit)}>Start reading</Button>
			{/if}
			<CopyLink class="field" label="Copy link to share" />
		</p>
	</div>

	<ul class="cards doors">
		{#each doors as door (door.label)}
			<li>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Card.Root class="card" href={door.href}>
					<span class="n">{door.n.toLocaleString('en')}</span>
					<strong>{door.label}</strong>
					<span class="muted small">{door.about}</span>
				</Card.Root>
			</li>
		{/each}
	</ul>

	{#if tasks > 0}
		<section aria-labelledby="schedule">
			<h2 id="schedule">Schedule</h2>
			<p>
				<a href={scheduleHref(id)}>{plural(tasks, 'scheduled task')}</a>
			</p>
			<ul class="chips">
				{#each common as { key, label, count } (key)}
					<li>
						<Badge variant="secondary" class="chip" href={scheduleHref(id, { every: key })}>
							{label}
							<span class="mono">{count}</span>
						</Badge>
					</li>
				{/each}
			</ul>
		</section>
	{/if}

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
					Details, revisions and access
				</a>
			</p>
		</aside>
	</div>
</div>

<style>
	.front {
		margin-top: calc(-1 * var(--fo-space-5));
		padding: var(--fo-space-8) 0;
	}

	.front > * {
		max-width: 52rem;
	}

	h1 {
		margin-bottom: var(--fo-space-4);
	}

	.chip strong {
		color: var(--fo-color-ink);
		font-weight: var(--fo-font-weight-semibold);
	}

	.chips :global(a.chip) {
		color: var(--fo-color-ink);
		text-decoration: none;
	}

	.chips :global(a.chip:hover) {
		border-color: var(--fo-color-frame);
	}

	.covers {
		margin-top: var(--fo-space-5);
	}

	.covers ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.covers li {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-3);
		align-items: baseline;
		padding: 0.125rem 0;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2) var(--fo-space-3);
		margin: var(--fo-space-6) 0 0;
	}

	.doors {
		grid-template-columns: repeat(auto-fit, minmax(11.5rem, 1fr));
		margin-top: var(--fo-space-8);
	}

	.doors :global(.card) {
		display: grid;
		align-content: start;
	}

	.n {
		font: var(--fo-font-size-xl) / var(--fo-line-height-tight) var(--fo-font-mono);
	}

	.body {
		display: grid;
		grid-template-columns: minmax(0, 1fr) minmax(15rem, 20rem);
		gap: 0 var(--fo-space-12);
		align-items: start;
	}

	.contents {
		columns: 20rem;
		column-gap: var(--fo-space-8);
		margin-left: calc(-1 * var(--fo-space-3));
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
	}

	.contents :global(ol > li) {
		break-inside: avoid;
	}

	.facts {
		grid-template-columns: minmax(0, 1fr);
		gap: 0;
	}

	.facts dd {
		margin-bottom: var(--fo-space-3);
	}

	aside p {
		margin-top: var(--fo-space-2);
	}

	@media (max-width: 56rem) {
		.body {
			grid-template-columns: minmax(0, 1fr);
		}
	}
</style>
