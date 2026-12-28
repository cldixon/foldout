<script lang="ts">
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
			<table class="grid">
				<thead>
					<tr><th>Table</th><th>Title</th><th>In</th><th class="n">Rows</th></tr>
				</thead>
				<tbody>
					{#each shown as table (table.id)}
						<tr>
							<td class="mono">{table.number}</td>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<td><a href={table.href}>{table.title || `Table ${table.number}`}</a></td>
							<td class="muted">{table.unit}</td>
							<td class="n mono">{table.rows}</td>
						</tr>
					{:else}
						<tr><td colspan="4" class="muted">No table matches that.</td></tr>
					{/each}
				</tbody>
			</table>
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

	.n {
		text-align: right;
	}
</style>
