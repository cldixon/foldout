<script lang="ts">
	import { figureHref, manualName, pageHref } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();
</script>

<svelte:head><title>Figures · {manualName(data.manual)}</title></svelte:head>

<div class="narrow">
	<h1>Figures</h1>
	{#if data.figures.length === 0}
		<p class="muted">No figures were found in this manual.</p>
	{:else}
		<div class="scroll-x">
			<table class="grid">
				<thead>
					<tr><th>Figure</th><th>Title</th><th>Sheets</th><th>Page</th></tr>
				</thead>
				<tbody>
					{#each data.figures as { id, figure, title, sheets, page } (id)}
						<tr>
							<td>{figure}</td>
							<td><a href={figureHref(data.manual.id, figure)}>{title}</a></td>
							<td>{sheets}</td>
							<td><a href={pageHref(data.manual.id, page, id)}>{page}</a></td>
						</tr>
					{/each}
				</tbody>
			</table>
		</div>
	{/if}
</div>

<style>
	.scroll-x {
		margin-top: 1rem;
	}
</style>
