<script lang="ts">
	import Check from '@lucide/svelte/icons/check';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { look as lookOf } from '#lib/look.ts';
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

	const look = $derived(lookOf(className));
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
	<Button
		variant={compact || look.field ? 'outline' : 'link'}
		size={compact ? 'icon-sm' : look.field ? 'lg' : 'sm'}
		class={[
			'print:hidden',
			look.rest,
			!compact && !look.field && 'quiet',
			added && 'border-focus bg-focus text-ground hover:bg-focus/90 hover:text-ground'
		]}
		aria-pressed={added}
		aria-label="{verb} {what} to job"
		title={added
			? `In "${job?.title}". Press to remove it.`
			: `${verb} to ${job ? `"${job.title}"` : 'a new job'}`}
		onclick={toggle}
	>
		{#if compact}
			{#if added}<Check />{:else}<Plus />{/if}
		{:else if added}
			<Check /> {part ? 'In job' : 'Pinned'}
		{:else}
			{verb} to job
		{/if}
	</Button>
{/if}
