<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { MAX_TITLE } from '#lib/jobs.ts';
	import { plural } from '#lib/manual.ts';
	import { chooseJob, createJob, deleteJob, jobs, updateJob } from '#lib/state/jobs.svelte.ts';
	import { ago } from '#lib/state/recents.svelte.ts';

	let title = $state('');
	let renaming = $state<string | null>(null);

	function create(event: SubmitEvent) {
		event.preventDefault();
		const id = createJob({ title: title.trim() || 'New job' });
		goto(resolve('/jobs/[id]', { id }));
	}

	function rename(event: SubmitEvent & { currentTarget: HTMLFormElement }, id: string) {
		event.preventDefault();
		const name = String(new FormData(event.currentTarget).get('title')).trim();
		if (name) updateJob(id, { title: name });
		renaming = null;
	}
</script>

<svelte:head><title>Jobs · Foldout</title></svelte:head>

<div class="page">
	<h1>Jobs</h1>

	<form onsubmit={create}>
		<Input
		
			aria-label="Name of a new job"
			placeholder="Name of a new job"
			maxlength={MAX_TITLE}
			bind:value={title}
		/>
		<Button size="lg" type="submit">Create job</Button>
	</form>

	{#if !jobs.ready}
		<p class="muted small">Opening your jobs…</p>
	{:else if jobs.list.length === 0}
		<p class="planned">
			<strong>No jobs yet.</strong> Create one above, or use “Add to job” on any part.
		</p>
	{:else}
		<ul class="rows">
			{#each jobs.list as job (job.id)}
				<li>
					<div class="what">
						{#if renaming === job.id}
							<form class="rename" onsubmit={(event) => rename(event, job.id)}>
								<!-- The person has just asked to type here. -->
								<!-- svelte-ignore a11y_autofocus -->
								<Input
								
									name="title"
									aria-label="Name"
									maxlength={MAX_TITLE}
									value={job.title}
									autofocus
									onkeydown={(event) => {
										if (event.key === 'Escape') renaming = null;
									}}
								/>
								<Button variant="outline" size="lg" type="submit">Save</Button>
							</form>
						{:else}
							<a href={resolve('/jobs/[id]', { id: job.id })}>{job.title}</a>
						{/if}
						<span class="muted small">
							{plural(job.parts.length, 'part')} · {job.refs.length} pinned{job.model
								? ` · for ${job.model}`
								: ''} · changed {ago(job.at)}
						</span>
					</div>
					<div class="ways">
						<Button variant="outline" size="sm"
						 class="chip"
							aria-pressed={job.id === jobs.current}
							title="What you add goes to the current job"
							onclick={() => chooseJob(job.id)}
						>
							{job.id === jobs.current ? 'Current job' : 'Make current'}
						</Button>
						<Button variant="link" size="sm" type="submit" class="quiet" onclick={() => (renaming = job.id)}>Rename</Button>
						<Button variant="link" size="sm" type="submit"
						 class="quiet"
							onclick={() => {
								if (confirm(`Delete the job “${job.title}”? This cannot be undone.`)) deleteJob(job.id);
							}}>Delete</Button>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	form {
		display: flex;
		gap: var(--fo-space-2);
		max-width: 32rem;
		margin: var(--fo-space-4) 0 var(--fo-space-6);
	}

	form :global(input) {
		flex: 1;
	}

	.rename {
		margin: 0;
	}

	.rows > li {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--fo-space-2) var(--fo-space-6);
	}

	.what {
		display: grid;
		flex: 1 1 18rem;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.what a {
		font-weight: var(--fo-font-weight-semibold);
	}

	.ways {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
	}
</style>
