<script lang="ts">
	import { toast as show } from 'svelte-sonner';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { Toaster } from '#lib/components/ui/sonner/index.ts';
	import { plural } from '#lib/manual.ts';
	import { currentJob, jobs, toast } from '#lib/state/jobs.svelte.ts';

	/** Says which job something was just added to, and leads there. */
	$effect(() => {
		if (toast.n === 0) return;
		const job = currentJob();
		if (!job) return;
		const counts = `${job.title} · ${plural(job.parts.length, 'part')} · ${job.refs.length} pinned`;
		show(toast.text, {
			id: 'job',
			description: jobs.unsaved ? `${counts}. Not saved. It will be lost when this tab closes.` : counts,
			action: { label: 'Open job', onClick: () => goto(resolve('/jobs/[id]', { id: job.id })) }
		});
	});
</script>

<Toaster position="bottom-center" duration={5000} class="print:hidden" />
