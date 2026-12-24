<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import JobSheet from '#lib/components/JobSheet.svelte';
	import { chooseJob, deleteJob, jobs } from '#lib/state/jobs.svelte.ts';
	import type { PageProps } from './$types';

	let { data, params }: PageProps = $props();

	// Only the browser has the job, so the server's page says that it is being opened.
	const job = $derived(jobs.list.find((job) => job.id === params.id));

	async function remove() {
		if (!job || !confirm(`Delete the job “${job.title}”? This cannot be undone.`)) return;
		const { id } = job;
		await goto(resolve('/jobs'));
		deleteJob(id);
	}
</script>

<svelte:head><title>{job?.title ?? 'Job'} · Foldout</title></svelte:head>

<div class="page">
	{#if job}
		<JobSheet {job} id={job.id} manuals={data.manuals}>
			{#snippet eyebrow()}
				<a href={resolve('/jobs')}>Jobs</a>
				{#if job.id === jobs.current}
					· Current job
				{/if}
			{/snippet}
			{#snippet actions()}
				{#if job.id !== jobs.current}
					<button
						class="field"
						title="What you add goes to the current job"
						onclick={() => chooseJob(job.id)}>Make this the current job</button
					>
				{/if}
				<button class="quiet" onclick={remove}>Delete job</button>
			{/snippet}
		</JobSheet>
	{:else if jobs.ready}
		<p class="eyebrow">Job</p>
		<h1>This job is not in this browser</h1>
		<p>
			A job is kept in the browser it was made in. It may have been deleted, or made on another device.
			To open someone else’s job, ask them for its share link.
		</p>
		<p><a href={resolve('/jobs')}>Go to your jobs</a></p>
	{:else}
		<p class="eyebrow">Job</p>
		<p class="muted">Opening the job…</p>
		<noscript><p>Jobs are kept in the browser, so this page needs JavaScript.</p></noscript>
	{/if}
</div>
