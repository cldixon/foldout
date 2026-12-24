<script lang="ts">
	import { blockHref } from '#lib/blocks.ts';
	import { figureHref, manualName, pageHref } from '#lib/manual.ts';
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

<div class="toolbar">
	<h1>Parts</h1>
	<label>
		Filter
		<input
			class="field"
			type="search"
			placeholder="Part number, stock number or name"
			bind:value={filter}
		/>
		<span class="muted" aria-live="polite">
			{matching.length.toLocaleString('en')} of {data.parts.length.toLocaleString('en')}
		</span>
	</label>
</div>

{#each groups as { figure, title, parts } (figure)}
	<section>
		<h2>
			{#if figure}
				<a href={figureHref(data.manual.id, figure)}>Figure {figure}{title ? `. ${title}` : ''}</a>
			{:else}
				Not in a figure
			{/if}
		</h2>
		<div class="scroll-x">
			<table class="grid">
				<thead>
					<tr>
						<th class="item">Item</th>
						<th class="number">Part number</th>
						<th>Description</th>
						<th class="number">Stock number</th>
						<th class="item">Qty</th>
						<th class="item">Page</th>
					</tr>
				</thead>
				<tbody>
					{#each parts as part (part.id)}
						<tr>
							<td>{part.item}</td>
							<td class="mono"><a href={blockHref(part.id)}>{part.partNumber}</a></td>
							<td style:padding-left="{0.5 + part.indent}rem">{part.description}</td>
							<td class="mono">{part.nsns.join(', ')}</td>
							<td>{part.quantity ?? ''}</td>
							<td><a href={pageHref(data.manual.id, part.page, part.id)}>{part.page}</a></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	</section>
{:else}
	<p class="muted">No part matches that.</p>
{/each}

<style>
	h1 {
		margin: 0;
	}

	input {
		width: 20rem;
		max-width: 100%;
	}

	section {
		max-width: 80rem;
	}

	h2 {
		font-size: 1rem;
	}

	table {
		min-width: 44rem;
		table-layout: fixed;
	}

	.item {
		width: 4rem;
	}

	.number {
		width: 12rem;
	}

	td {
		overflow-wrap: anywhere;
	}
</style>
