<script lang="ts">
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { resolve } from '$app/paths';
	import type { CommonPart } from '#lib/connections.ts';
	import { partHref, plural } from '#lib/manual.ts';

	/** Parts that are used in several places. `byManual` says which manual each figure is in. */
	let { parts, byManual = false }: { parts: CommonPart[]; byManual?: boolean } = $props();

	const FIRST = 15;
	let all = $state(false);
	const shown = $derived(all ? parts : parts.slice(0, FIRST));

	/** Each figure once, by the first row in it that lists the part. */
	function figures(part: CommonPart) {
		const seen = new Map<string, CommonPart['places'][number]>();
		for (const place of part.places) {
			const key = `${place.manual_id}/${place.figure}`;
			if (!seen.has(key)) seen.set(key, place);
		}
		return Array.from(
			Map.groupBy(seen.values(), (place) => (byManual ? place.manual_title : '')),
			([manual, places]) => ({ manual, places })
		);
	}
</script>

<div class="sheet-table">
	<Table.Root class="grid common-parts">
		<Table.Header>
			<Table.Row>
				<Table.Head>Part number</Table.Head>
				<Table.Head>Description</Table.Head>
				{#if byManual}<Table.Head class="n">Manuals</Table.Head>{/if}
				<Table.Head class="n">Figures</Table.Head>
				<Table.Head class="n">Quantity</Table.Head>
				<Table.Head>Where</Table.Head>
			</Table.Row>
		</Table.Header>
		<Table.Body>
			{#each shown as part (part.part_number)}
				<Table.Row>
					<Table.Cell class="number mono"><a href={partHref(part.part_number)}>{part.part_number}</a></Table.Cell>
					<Table.Cell class="name">
						{part.description}
						{#if part.nsns.length > 0}
							<div class="muted mono nsn">{part.nsns.join(', ')}</div>
						{/if}
						{#if part.cagecs.length > 1}
							<div class="muted note">
								Listed under {part.cagecs.length} maker codes ({part.cagecs.join(', ')}), so check that it
								is the same part.
							</div>
						{/if}
					</Table.Cell>
					{#if byManual}
						<Table.Cell class="n mono"><span class="label">Manuals</span> {part.manuals}</Table.Cell>
					{/if}
					<Table.Cell class="n mono"><span class="label">Used in</span> {part.figures}
						<span class="label">{part.figures === 1 ? 'figure' : 'figures'}</span></Table.Cell>
					<Table.Cell class="n">
						<span class="label">Quantity</span>
						<span class="mono">{part.quantity?.toLocaleString('en') ?? 'Not given'}</span>
						{#if part.quantity !== null && part.rows_without_quantity > 0}
							<div class="muted note">{plural(part.rows_without_quantity, 'row')} without a number</div>
						{/if}
					</Table.Cell>
					<Table.Cell class="where">
						{#each figures(part) as { manual, places } (manual)}
							<div>
								{#if manual}<span class="muted">{manual}:</span>{/if}
								<span class={['label', { named: manual }]}>In figures</span>
								{#each places as place (place.block_id)}
									<a
										class="mono"
										href={resolve('/blocks/[id]', { id: place.block_id })}
										title={place.figure
											? `Figure ${place.figure}${place.figure_title ? `. ${place.figure_title}` : ''}`
											: 'The list of bulk items'}
										aria-label={place.figure
											? `Figure ${place.figure}${place.figure_title ? `, ${place.figure_title}` : ''}`
											: undefined}>{place.figure ?? 'Bulk'}</a
									>
								{/each}
							</div>
						{/each}
					</Table.Cell>
				</Table.Row>
			{/each}
		</Table.Body>
	</Table.Root>
</div>
{#if parts.length > FIRST}
	<p class="more">
		<Button variant="outline" size="lg" aria-expanded={all} onclick={() => (all = !all)}>
			{all ? `Show the first ${FIRST}` : `Show all ${parts.length} parts`}
		</Button>
	</p>
{/if}

<style>
	:global(.common-parts .number) {
		white-space: nowrap;
	}

	:global(.common-parts .n) {
		text-align: right;
	}

	.nsn,
	.note {
		font-size: var(--fo-font-size-xs);
	}

	:global(.common-parts .where) {
		width: 34%;
	}

	:global(.common-parts .where a) {
		display: inline-block;
		min-width: 1.75rem;
		padding: 0 var(--fo-space-1);
	}

	.label {
		display: none;
		color: var(--fo-color-muted);
		font-family: var(--fo-font-sans);
	}

	.more {
		margin: var(--fo-space-3) 0 0;
	}

	/* On a phone each part is a block of its own, because the table does not fit. */
	@container main (max-width: 44rem) {
		:global(.common-parts thead) {
			display: none;
		}

		:global(.common-parts tr) {
			display: flex;
			flex-wrap: wrap;
			gap: var(--fo-space-1) var(--fo-space-5);
			padding: var(--fo-space-3);
			border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		}

		:global(.common-parts tr:last-child) {
			border-bottom: 0;
		}

		:global(.common-parts),
		:global(.common-parts tbody) {
			display: block;
		}

		:global(.common-parts td) {
			padding: 0;
			border: 0;
		}

		:global(.common-parts .number),
		:global(.common-parts .name),
		:global(.common-parts .where) {
			flex: 1 0 100%;
			width: auto;
		}

		:global(.common-parts .number) {
			font-weight: var(--fo-font-weight-medium);
		}

		:global(.common-parts .n) {
			text-align: left;
		}

		.label {
			display: inline;
		}

		.label.named {
			display: none;
		}

		:global(.common-parts .where a) {
			min-width: 2.25rem;
			padding-block: var(--fo-space-1);
		}
	}
</style>
