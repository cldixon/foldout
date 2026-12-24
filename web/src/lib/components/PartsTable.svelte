<script lang="ts">
	import { awayFromAssembly } from '#lib/assembly.ts';
	import type { PartLine } from '#lib/types.ts';
	import PartName from './PartName.svelte';
	import { partFrom } from '#lib/jobs.ts';
	import AddToJob from './AddToJob.svelte';

	/**
	 * Rows of a parts list. A part number leads to the part's own page, and an item number to the
	 * drawing with that part lit.
	 */
	let { rows }: { rows: PartLine[] } = $props();

	const away = $derived(awayFromAssembly(rows));
</script>

<div class="scroll-x sheet-table">
	<table class="grid">
		<thead>
			<tr>
				<th class="item">Item</th>
				<th class="number">Part number</th>
				<th>Description</th>
				<th class="number">Stock number</th>
				<th class="qty">Qty</th>
				<th class="job">Job</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as part (part.id)}
				<tr id={part.id}>
					<td class="mono">
						{#if part.inFigure}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a href={part.inFigure} title="Show on the drawing">{part.item}</a>
						{:else}
							{part.item}
						{/if}
					</td>
					<td class="mono">
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a href={part.href}>{part.partNumber}</a>
					</td>
					<td>
						<PartName {...part} away={away.has(part.id)}>
							{#each part.notes.filter((note) => !note.startsWith('UOC:')) as note, i (i)}
								<div class="muted note">{note}</div>
							{/each}
						</PartName>
					</td>
					<td class="mono">{part.nsns.join(', ')}</td>
					<td class="mono qty">{part.quantity ?? ''}</td>
					<td class="job"><AddToJob compact part={partFrom({ ...part, href: part.inFigure })} /></td>
				</tr>
			{/each}
		</tbody>
	</table>
</div>

<style>
	table {
		min-width: 48rem;
		table-layout: fixed;
	}

	.item {
		width: 4rem;
	}

	.qty {
		width: 4rem;
		text-align: right;
	}

	.number {
		width: 11rem;
	}

	td {
		overflow-wrap: anywhere;
	}

	.note {
		font-size: var(--fo-font-size-xs);
	}
</style>
