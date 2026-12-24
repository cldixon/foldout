<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import JobSheet from '#lib/components/JobSheet.svelte';
	import { decodeJob } from '#lib/jobs.ts';
	import { createJob } from '#lib/state/jobs.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Undefined until the browser has read it: what follows the "#" is never sent to the server. */
	let job = $state.raw<ReturnType<typeof decodeJob>>();
	$effect(() => {
		job = decodeJob(page.url.hash.slice(1));
	});

	function save() {
		if (job) goto(resolve('/jobs/[id]', { id: createJob(job) }));
	}
</script>

<svelte:head>
	<title>{job?.title ?? 'Shared job'} · Foldout</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	{#if job}
		<JobSheet {job} manuals={data.manuals}>
			{#snippet eyebrow()}Shared job · read only{/snippet}
			{#snippet actions()}
				<button class="field primary" onclick={save}>Save a copy to my jobs</button>
			{/snippet}
		</JobSheet>
	{:else if job === null}
		<p class="eyebrow">Shared job</p>
		<h1>This link does not hold a job</h1>
		<p>
			It may have been cut short when it was sent. The whole job is in the link, so ask for it to be
			copied and sent again.
		</p>
		<p><a href={resolve('/jobs')}>Go to your jobs</a></p>
	{:else}
		<p class="eyebrow">Shared job</p>
		<p class="muted">Opening the job…</p>
		<noscript><p>The job is read in the browser, so this page needs JavaScript.</p></noscript>
	{/if}
</div>
