<script lang="ts">
	import * as Table from '#lib/components/ui/table/index.ts';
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
	<Table.Root class="grid parts-table">
		<Table.Header>
			<Table.Row>
				<Table.Head class="item">Item</Table.Head>
				<Table.Head class="number">Part number</Table.Head>
				<Table.Head>Description</Table.Head>
				<Table.Head class="number">Stock number</Table.Head>
				<Table.Head class="qty">Qty</Table.Head>
				<Table.Head class="job">Job</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each rows as part (part.id)}
				<Table.Row id={part.id}>
					<Table.Cell class="mono">
						{#if part.inFigure}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a href={part.inFigure} title="Show on the drawing">{part.item}</a>
						{:else}
							{part.item}
						{/if}
					</Table.Cell>
					<Table.Cell class="mono">
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a href={part.href}>{part.partNumber}</a>
					</Table.Cell>
					<Table.Cell>
						<PartName {...part} away={away.has(part.id)}>
							{#each part.notes.filter((note) => !note.startsWith('UOC:')) as note, i (i)}
								<div class="muted note">{note}</div>
							{/each}
						</PartName>
					</Table.Cell>
					<Table.Cell class="mono">{part.nsns.join(', ')}</Table.Cell>
					<Table.Cell class="mono qty">{part.quantity ?? ''}</Table.Cell>
					<Table.Cell class="job"><AddToJob compact part={partFrom({ ...part, href: part.inFigure })} /></Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</div>

<style>
	:global(.parts-table) {
		min-width: 48rem;
		table-layout: fixed;
	}

	:global(.parts-table .item) {
		width: 4rem;
	}

	:global(.parts-table .qty) {
		width: 4rem;
		text-align: right;
	}

	:global(.parts-table .number) {
		width: 11rem;
	}

	:global(.parts-table td) {
		overflow-wrap: anywhere;
	}

	.note {
		font-size: var(--fo-font-size-xs);
	}
</style>
