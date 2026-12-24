<script lang="ts">
	import type { JobPart, JobRef } from '#lib/jobs.ts';
	import { addToJob, currentJob, inCurrentJob, removeFromJob, tell } from '#lib/state/jobs.svelte.ts';

	/**
	 * Adds a part to the current job, or pins a section, table or figure to it. The same control
	 * takes it out again. `compact` is a square for the end of a table's row.
	 */
	let {
		part,
		pin,
		compact = false,
		class: className = 'quiet'
	}: { part?: JobPart | null; pin?: JobRef; compact?: boolean; class?: string } = $props();

	const id = $derived(part?.id ?? pin?.id);
	const added = $derived(id !== undefined && inCurrentJob(id));
	const job = $derived(currentJob());
	const what = $derived(part?.partNumber ?? pin?.title ?? '');
	const verb = $derived(part ? 'Add' : 'Pin');

	function toggle(event: MouseEvent) {
		// A row of the figure view is itself something to click.
		event.stopPropagation();
		if (!id) return;
		if (added && job) {
			removeFromJob(job.id, id);
			tell(`Removed ${what}`);
		} else {
			addToJob(part ? { part } : { ref: pin! });
			tell(`${part ? 'Added' : 'Pinned'} ${what}`);
		}
	}
</script>

{#if id}
	<button
		type="button"
		class={[compact ? 'compact' : className, 'to-job', { added }]}
		aria-pressed={added}
		aria-label="{verb} {what} to job"
		title={added
			? `In "${job?.title}". Press to remove it.`
			: `${verb} to ${job ? `"${job.title}"` : 'a new job'}`}
		onclick={toggle}
	>
		{#if compact}
			{added ? '✓' : '+'}
		{:else if added}
			✓ {part ? 'In job' : 'Pinned'}
		{:else}
			{verb} to job
		{/if}
	</button>
{/if}

<style>
	.compact {
		display: inline-grid;
		place-items: center;
		width: 1.625rem;
		height: 1.625rem;
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		font: var(--fo-font-size-md) / 1 var(--fo-font-sans);
		cursor: pointer;
	}

	.compact:hover {
		background: var(--fo-color-sunken);
	}

	/* What is switched on is filled, wherever the control sits. */
	.to-job.added {
		border-color: var(--fo-color-focus);
		background: var(--fo-color-focus);
		color: var(--fo-color-ground);
		font-weight: var(--fo-font-weight-medium);
	}

	@media print {
		.to-job {
			display: none;
		}
	}
</style>
