<script lang="ts">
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
	<p class="muted intro">
		A job holds the parts to pull or order for a repair, and the pages that explain the work. Jobs are
		kept in this browser only. To give one to someone else, copy its share link.
	</p>

	<form onsubmit={create}>
		<input
			class="field"
			aria-label="Name of a new job"
			placeholder="Name of a new job"
			maxlength={MAX_TITLE}
			bind:value={title}
		/>
		<button class="field primary">Create job</button>
	</form>

	{#if !jobs.ready}
		<p class="muted small">Opening your jobs…</p>
	{:else if jobs.list.length === 0}
		<p class="planned">
			<strong>There are no jobs yet.</strong> Create one here, or press “Add to job” on any part and one
			is made for you.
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
								<input
									class="field"
									name="title"
									aria-label="Name"
									maxlength={MAX_TITLE}
									value={job.title}
									autofocus
									onkeydown={(event) => {
										if (event.key === 'Escape') renaming = null;
									}}
								/>
								<button class="field">Save</button>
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
						<button
							class="chip"
							aria-pressed={job.id === jobs.current}
							title="What you add goes to the current job"
							onclick={() => chooseJob(job.id)}
						>
							{job.id === jobs.current ? 'Current job' : 'Make current'}
						</button>
						<button class="quiet" onclick={() => (renaming = job.id)}>Rename</button>
						<button
							class="quiet"
							onclick={() => {
								if (confirm(`Delete the job “${job.title}”? This cannot be undone.`)) deleteJob(job.id);
							}}>Delete</button
						>
					</div>
				</li>
			{/each}
		</ul>
	{/if}
</div>

<style>
	.intro {
		max-width: 44rem;
	}

	form {
		display: flex;
		gap: var(--fo-space-2);
		max-width: 32rem;
		margin: var(--fo-space-4) 0 var(--fo-space-6);
	}

	form input {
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
