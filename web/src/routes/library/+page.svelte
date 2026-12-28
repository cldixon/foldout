<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import FileText from '@lucide/svelte/icons/file-text';
	import { resolve } from '$app/paths';
	import {
		count,
		familyLabel,
		identifiers,
		manualHref,
		manualName,
		plural,
		TRUST
	} from '#lib/manual.ts';
	import { fileHref } from '#lib/blocks.ts';
	import Drawing from '#lib/components/Drawing.svelte';
	import type { ManualSummary } from '#lib/types.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');
	let kind = $state('');
	let need = $state<string[]>([]);
	let order = $state<'name' | 'revision' | 'added'>('name');

	const kinds = $derived([...new Set(data.manuals.map(familyLabel))].sort());
	const NEEDS = [
		{ type: 'part_row', label: 'Has parts lists' },
		{ type: 'figure', label: 'Has figures' },
		{ type: 'notice', label: 'Has warnings' }
	];

	const words = (manual: ManualSummary) =>
		[
			manual.document.title,
			manual.document.short_title,
			identifiers(manual),
			manual.document.publisher,
			...(manual.document.equipment ?? []).flatMap((e) => [e.model, e.description, e.nsn])
		]
			.join(' ')
			.toLowerCase();

	const shown = $derived(
		data.manuals
			.filter((manual) => {
				const text = words(manual);
				return (
					(!kind || familyLabel(manual) === kind) &&
					need.every((type) => count(manual, type) > 0) &&
					filter
						.toLowerCase()
						.split(/\s+/)
						.every((word) => text.includes(word))
				);
			})
			.sort((a, b) =>
				order === 'name'
					? manualName(a).localeCompare(manualName(b))
					: order === 'revision'
						? b.document.revision.localeCompare(a.document.revision)
						: (b.ingested_at ?? '').localeCompare(a.ingested_at ?? '')
			)
	);

	function toggle(type: string) {
		need = need.includes(type) ? need.filter((t) => t !== type) : [...need, type];
	}
</script>

<svelte:head><title>Library · Foldout</title></svelte:head>

<div class="page">
	<div class="toolbar">
		<h1>Library</h1>
		<Button size="lg" href={resolve('/library/add')}>Add a manual</Button>
	</div>

	<div class="controls">
		<Input
		
			type="search"
			aria-label="Filter manuals"
			placeholder="Filter by name, number, model or publisher"
			bind:value={filter}
		/>
		<Label class="small">
			<span class="muted">Sort</span>
			<NativeSelect bind:value={order}>
				<NativeSelectOption value="name">Name</NativeSelectOption>
				<NativeSelectOption value="revision">Newest revision</NativeSelectOption>
				<NativeSelectOption value="added">Recently added</NativeSelectOption>
			</NativeSelect>
		</Label>
	</div>
	<div class="facets" role="group" aria-label="Narrow the list">
		<Button variant="outline" size="sm" class="chip" aria-pressed={kind === ''} onclick={() => (kind = '')}>All kinds</Button>
		{#each kinds as k (k)}
			<Button variant="outline" size="sm" class="chip" aria-pressed={kind === k} onclick={() => (kind = kind === k ? '' : k)}>
				{k}
			</Button>
		{/each}
		<span class="gap" aria-hidden="true"></span>
		{#each NEEDS as { type, label } (type)}
			<Button variant="outline" size="sm" class="chip" aria-pressed={need.includes(type)} onclick={() => toggle(type)}>
				{label}
			</Button>
		{/each}
	</div>

	<p class="muted small" aria-live="polite">
		{shown.length === data.manuals.length
			? plural(shown.length, 'manual')
			: `${shown.length} of ${plural(data.manuals.length, 'manual')}`}
	</p>

	{#if data.manuals.length === 0}
		<p class="planned">No manuals have been loaded yet.</p>
	{:else if shown.length === 0}
		<p class="planned">No manual matches that.</p>
	{:else}
		<ul class="list">
			<li class="names" aria-hidden="true">
				<span></span><span>Manual</span><span>Covers</span><span>Revision</span><span>Contents</span>
			</li>
			{#each shown as manual (manual.id)}
				{const document = $derived(manual.document)}
				<li>
					<a href={manualHref(manual.id)}>
						{const cover = $derived(data.covers[manual.id]?.[0])}
						<span class={{ thumb: true, blank: !cover }} aria-hidden="true">
							{#if cover}
								<Drawing src={fileHref(manual.id, cover.image)} full={cover.viewBox} crop={cover.crop} />
							{:else}
								<FileText size={20} strokeWidth={1.5} aria-hidden="true" />
							{/if}
						</span>
						<span class="name">
							<span class="eyebrow">{familyLabel(manual)}</span>
							<strong>{manualName(manual)}</strong>
							<span class="ids">
								{#each document.identifiers as { system, value } (system)}
									<span>{system} {value}</span>
								{/each}
							</span>
						</span>
						<span class="covers small">
							{#each document.equipment ?? [] as { model, nsn } (model)}
								<span>
									{model}
									{#if nsn}<span class="muted mono">{nsn}</span>{/if}
								</span>
							{:else}
								<span class="muted">No equipment named</span>
							{/each}
						</span>
						<span class="small">
							{document.revision_label ?? document.revision}
							<span class="muted trust">{TRUST.ai_parsed.label}</span>
						</span>
						<span class="small counts">
							{#each [['section', 'section'], ['figure', 'figure'], ['part_row', 'part'], ['table', 'table'], ['notice', 'warning']] as [type, word] (type)}
								{#if count(manual, type) > 0}<span>{plural(count(manual, type), word)}</span>{/if}
							{/each}
						</span>
					</a>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	h1 {
		margin: 0;
	}

	.controls {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-2) var(--fo-space-4);
		align-items: center;
	}

	.controls :global(input) {
		flex: 1 1 18rem;
		max-width: 32rem;
	}

	.controls :global(label) {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
		margin-left: auto;
	}

	.facets {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-2);
		margin: var(--fo-space-3) 0 var(--fo-space-4);
	}

	.gap {
		width: 0.75rem;
	}

	.list {
		margin: var(--fo-space-2) 0 0;
		padding: 0;
		list-style: none;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-surface);
		box-shadow: var(--fo-shadow-panel);
		overflow: hidden;
	}

	.names,
	.list a {
		display: grid;
		grid-template-columns: 3.5rem minmax(0, 2.2fr) minmax(0, 1.3fr) minmax(0, 0.9fr) minmax(0, 1.1fr);
		gap: var(--fo-space-1) var(--fo-space-6);
		padding: var(--fo-space-4) var(--fo-space-4);
	}

	.names {
		padding-block: var(--fo-space-2);
		background: var(--fo-color-band);
		color: var(--fo-color-on-band);
		font-size: var(--fo-font-size-label);
		font-weight: var(--fo-font-weight-medium);
		letter-spacing: var(--fo-letter-spacing-label);
		text-transform: uppercase;
	}

	.list li + li {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	.list a {
		color: inherit;
		text-decoration: none;
	}

	.list a:hover {
		background: var(--fo-color-sunken);
	}

	.list a > span {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.eyebrow {
		margin: 0;
	}

	.list a > .thumb {
		display: grid;
		place-items: center;
		width: 3.5rem;
		height: 4.25rem;
		overflow: hidden;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		border-radius: var(--fo-radius-md);
		background: var(--fo-color-paper);
		color: var(--fo-color-muted);
	}

	.thumb.blank {
		background: var(--fo-color-sunken);
	}

	.ids {
		display: flex;
		flex-flow: wrap;
		gap: 0 var(--fo-space-4);
		color: var(--fo-color-muted);
		font: var(--fo-font-size-xs) / var(--fo-line-height-body) var(--fo-font-mono);
	}

	@media (max-width: 52rem) {
		.names {
			display: none;
		}

		.list a {
			grid-template-columns: 3.5rem 1fr 1fr;
		}

		.name {
			grid-column: 2 / -1;
		}

		.list a > .thumb {
			grid-row: span 2;
		}

		.counts {
			display: none !important;
		}
	}
</style>
