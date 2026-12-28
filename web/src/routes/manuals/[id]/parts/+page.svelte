<script lang="ts">
	import { Input } from '#lib/components/ui/input/index.ts';
	import PartsTable from '#lib/components/PartsTable.svelte';
	import { figureHref, manualName } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');

	/** Part and stock numbers match with or without their dashes. */
	const plain = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

	const matching = $derived.by(() => {
		const words = filter.toLowerCase().split(/\s+/).filter(Boolean);
		if (words.length === 0) return data.parts;
		return data.parts.filter((part) => {
			const text = `${part.partNumber} ${part.description} ${part.nsns.join(' ')} ${part.cagec}`;
			const lower = text.toLowerCase();
			const squeezed = plain(text);
			return words.every(
				(word) => lower.includes(word) || (plain(word) && squeezed.includes(plain(word)))
			);
		});
	});

	/** The rows under the figure whose parts list they are printed in. */
	const groups = $derived(
		Array.from(
			Map.groupBy(matching, (part) => part.figure),
			([figure, parts]) => ({
				figure,
				title: data.figures.find((f) => f.figure === figure)?.title,
				parts
			})
		)
	);
</script>

<svelte:head><title>Parts · {manualName(data.manual)}</title></svelte:head>

<div class="page">
	<div class="toolbar">
		<div>
			<h1>Parts</h1>
			<span class="muted small" aria-live="polite">
				{matching.length.toLocaleString('en')} of {data.parts.length.toLocaleString('en')} rows
			</span>
		</div>
		<Input
		
			type="search"
			aria-label="Filter parts"
			placeholder="Part number, stock number or name"
			bind:value={filter}
		/>
	</div>

	{#each groups as { figure, title, parts } (figure)}
		<section>
			<h2>
				{#if figure && figure !== 'BULK'}
					<a href={figureHref(data.manual.id, figure)}>
						Figure {figure}{title ? `. ${title}` : ''}
					</a>
				{:else if figure === 'BULK'}
					Bulk items
				{:else}
					Not in a figure
				{/if}
				<span class="muted">{parts.length}</span>
			</h2>
			<PartsTable rows={parts} />
		</section>
	{:else}
		<p class="planned">No part matches that.</p>
	{/each}
</div>

<style>
	h1 {
		margin: 0;
	}

	.page :global(input) {
		width: 22rem;
		max-width: 100%;
	}

	h2 {
		font-size: var(--fo-font-size-body);
	}

	h2 .muted {
		margin-left: var(--fo-space-1);
		font: var(--fo-font-size-sm) var(--fo-font-mono);
	}
</style>
