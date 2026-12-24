<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import { manualName, plural } from '#lib/manual.ts';
	import { SEVERITY } from '#lib/reader.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	let only = $state('');
	const kinds = $derived(
		Array.from(
			Map.groupBy(data.notices, (notice) => notice.severity),
			([severity, list]) => ({ severity, count: list.length })
		)
	);
	const groups = $derived(
		Array.from(
			Map.groupBy(
				data.notices.filter((notice) => !only || notice.severity === only),
				(notice) => notice.unit
			)
		)
	);
</script>

<svelte:head><title>Warnings and notes · {manualName(data.manual)}</title></svelte:head>

<div class="page narrow">
	<h1>Warnings and notes</h1>
	<p class="muted">
		{plural(data.notices.length, 'notice')} in this manual, in the order they are printed. Each leads
		to its place, where it stands before what it governs.
	</p>

	{#if data.notices.length === 0}
		<p class="planned">No warnings, cautions or notes were found in this manual.</p>
	{:else}
		{#if kinds.length > 1}
			<div class="chips" role="group" aria-label="Show">
				<button class="chip" aria-pressed={only === ''} onclick={() => (only = '')}>All</button>
				{#each kinds as { severity, count } (severity)}
					<button class="chip" aria-pressed={only === severity} onclick={() => (only = severity)}>
						{SEVERITY[severity] ?? severity}
						{count}
					</button>
				{/each}
			</div>
		{/if}
		{#each groups as [unit, notices] (unit)}
			<h2>{unit}</h2>
			<ul>
				{#each notices as notice (notice.id)}
					<li>
						<Notice severity={notice.severity} text={notice.text} />
						<p class="small where">
							{#if notice.within}<span class="muted">In {notice.within}.</span>{/if}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							{#if notice.href}<a href={notice.href}>Read it in place</a>{/if}
						</p>
					</li>
				{/each}
			</ul>
		{/each}
	{/if}
</div>

<style>
	.narrow {
		max-width: 48rem;
	}

	h2 {
		font-size: 1rem;
	}

	ul {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		margin-bottom: 1rem;
	}

	.where {
		margin: 0.25rem 0 0;
	}

	.chip {
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.chip[aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
</style>
