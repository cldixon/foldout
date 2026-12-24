<script lang="ts">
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
		<a class="field primary" href={resolve('/library/add')}>Add a manual</a>
	</div>

	<div class="controls">
		<input
			class="field"
			type="search"
			aria-label="Filter manuals"
			placeholder="Filter by name, number, model or publisher"
			bind:value={filter}
		/>
		<label class="small">
			<span class="muted">Sort</span>
			<select class="field" bind:value={order}>
				<option value="name">Name</option>
				<option value="revision">Newest revision</option>
				<option value="added">Recently added</option>
			</select>
		</label>
	</div>
	<div class="facets" role="group" aria-label="Narrow the list">
		<button class="chip" aria-pressed={kind === ''} onclick={() => (kind = '')}>All kinds</button>
		{#each kinds as k (k)}
			<button class="chip" aria-pressed={kind === k} onclick={() => (kind = kind === k ? '' : k)}>
				{k}
			</button>
		{/each}
		<span class="gap" aria-hidden="true"></span>
		{#each NEEDS as { type, label } (type)}
			<button class="chip" aria-pressed={need.includes(type)} onclick={() => toggle(type)}>
				{label}
			</button>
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
				<span>Manual</span><span>Covers</span><span>Revision</span><span>Contents</span>
			</li>
			{#each shown as manual (manual.id)}
				{const document = $derived(manual.document)}
				<li>
					<a href={manualHref(manual.id)}>
						<span class="name">
							<span class="eyebrow">{familyLabel(manual)}</span>
							<strong>{manualName(manual)}</strong>
							<span class="ids small">
								{#each document.identifiers as { system, value } (system)}
									<span><span class="muted">{system}</span> <span class="mono">{value}</span></span>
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
		gap: 0.5rem 1rem;
		align-items: center;
	}

	.controls input {
		flex: 1 1 18rem;
		max-width: 32rem;
	}

	.controls label {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		margin-left: auto;
	}

	.facets {
		display: flex;
		flex-wrap: wrap;
		gap: 0.375rem;
		margin: 0.75rem 0 1rem;
	}

	.facets button {
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.facets [aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	.gap {
		width: 0.75rem;
	}

	.list {
		margin: 0.5rem 0 0;
		padding: 0;
		list-style: none;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: var(--surface);
		overflow: hidden;
	}

	.names,
	.list a {
		display: grid;
		grid-template-columns: minmax(0, 2.2fr) minmax(0, 1.3fr) minmax(0, 0.9fr) minmax(0, 1.1fr);
		gap: 0.25rem 1.5rem;
		padding: 0.875rem 1.125rem;
	}

	.names {
		padding-block: 0.5rem;
		background: var(--sunken);
		color: var(--muted);
		font-size: 0.8125rem;
		font-weight: 600;
	}

	.list li + li {
		border-top: 1px solid var(--line);
	}

	.list a {
		color: inherit;
		text-decoration: none;
	}

	.list a:hover {
		background: var(--accent-soft);
	}

	.list a > span {
		display: flex;
		flex-direction: column;
		min-width: 0;
	}

	.eyebrow {
		margin: 0;
	}

	.ids {
		flex-direction: row;
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.875rem;
	}

	@media (max-width: 52rem) {
		.names {
			display: none;
		}

		.list a {
			grid-template-columns: 1fr 1fr;
		}

		.name {
			grid-column: 1 / -1;
		}

		.counts {
			display: none !important;
		}
	}
</style>
