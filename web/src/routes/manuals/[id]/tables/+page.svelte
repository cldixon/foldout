<script lang="ts">
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { manualName, plural } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let filter = $state('');
	const shown = $derived(
		data.tables.filter((t) =>
			`table ${t.number} ${t.title} ${t.unit}`.toLowerCase().includes(filter.trim().toLowerCase())
		)
	);
</script>

<svelte:head><title>Tables · {manualName(data.manual)}</title></svelte:head>

<div class="page">
	<div class="toolbar">
		<div>
			<h1>Tables</h1>
			<span class="muted small" aria-live="polite">
				{shown.length === data.tables.length
					? plural(shown.length, 'table')
					: `${shown.length} of ${data.tables.length}`}
			</span>
		</div>
		<Input
		
			type="search"
			aria-label="Filter tables"
			placeholder="Filter by number, title or chapter"
			bind:value={filter}
		/>
	</div>

	{#if data.tables.length === 0}
		<p class="planned">No tables were found in this manual.</p>
	{:else}
		<div class="scroll-x sheet-table">
			<Table.Root class="grid tables-list">
				<Table.Header>
					<Table.Row><Table.Head>Table</Table.Head><Table.Head>Title</Table.Head><Table.Head>In</Table.Head><Table.Head class="n">Rows</Table.Head></Table.Row>
				</Table.Header>
				<Table.Body>
					{#each shown as table (table.id)}
						<Table.Row>
							<Table.Cell class="mono">{table.number}</Table.Cell>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<Table.Cell><a href={table.href}>{table.title || `Table ${table.number}`}</a></Table.Cell>
							<Table.Cell class="muted">{table.unit}</Table.Cell>
							<Table.Cell class="n mono">{table.rows}</Table.Cell>
						</Table.Row>
					{:else}
						<Table.Row><Table.Cell colspan={4} class="muted">No table matches that.</Table.Cell></Table.Row>
					{/each}
				</Table.Body>
			</Table.Root>
		</div>
	{/if}
</div>

<style>
	h1 {
		margin: 0;
	}

	.page :global(input) {
		width: 20rem;
		max-width: 100%;
	}

	:global(.tables-list .n) {
		text-align: right;
	}
</style>
