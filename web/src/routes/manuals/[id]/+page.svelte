<script lang="ts">
	import BlockView from '#lib/components/BlockView.svelte';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const last = $derived(data.manual.page_count ?? Infinity);
</script>

<svelte:head><title>{data.manual.title} · Foldout</title></svelte:head>

<h1>{data.manual.title}</h1>
<p class="muted">
	{data.manual.id}{#if data.manual.revision}, {data.manual.revision}{/if}. {data.manual.license}.
	{#if data.manual.source_url?.startsWith('https://')}
		<a href={data.manual.source_url} rel="external">Original PDF</a>
	{/if}
</p>

<nav aria-label="Pages">
	{#if data.pageNumber > 1}<a href="?page={data.pageNumber - 1}">Previous</a>{/if}
	<form>
		<label>
			Page
			<input
				type="number"
				name="page"
				min="1"
				max={data.manual.page_count}
				value={data.pageNumber}
			/>
		</label>
		{#if data.manual.page_count}of {data.manual.page_count}{/if}
	</form>
	{#if data.pageNumber < last}<a href="?page={data.pageNumber + 1}">Next</a>{/if}
</nav>

{#each data.blocks as block (block.annotation.id)}
	<BlockView {block} />
{:else}
	<p class="muted">Nothing has been extracted from this page.</p>
{/each}

<style>
	nav,
	form {
		display: flex;
		align-items: center;
		gap: 0.75rem;
	}

	nav {
		margin: 1.5rem 0;
		padding: 0.75rem 0;
		border-block: 1px solid var(--line);
	}

	input {
		width: 5rem;
		padding: 0.25rem 0.5rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: var(--surface);
		color: inherit;
		font: inherit;
	}
</style>
