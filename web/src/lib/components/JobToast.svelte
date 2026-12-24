<script lang="ts">
	import { resolve } from '$app/paths';
	import { plural } from '#lib/manual.ts';
	import { currentJob, jobs, toast } from '#lib/state/jobs.svelte.ts';

	/** Says which job something was just added to, and leads there. */
	let shown = $state(false);
	const job = $derived(currentJob());

	$effect(() => {
		if (toast.n === 0) return;
		shown = true;
		const timer = setTimeout(() => (shown = false), 5000);
		return () => clearTimeout(timer);
	});
</script>

<div class="toast" role="status">
	{#if shown && job}
		<p>
			<span>{toast.text}</span>
			<a href={resolve('/jobs/[id]', { id: job.id })} onclick={() => (shown = false)}>{job.title}</a>
			<span class="muted">
				{plural(job.parts.length, 'part')} · {job.refs.length} pinned
			</span>
			{#if jobs.unsaved}
				<span>This browser could not save it, so it will be lost when the tab closes.</span>
			{/if}
		</p>
	{/if}
</div>

<style>
	.toast {
		position: fixed;
		z-index: 20;
		bottom: var(--fo-space-4);
		left: var(--gutter);
		right: var(--gutter);
		display: grid;
		justify-items: center;
		pointer-events: none;
	}

	p {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-3);
		max-width: 40rem;
		margin: 0;
		padding: var(--fo-space-2) var(--fo-space-4);
		border: var(--fo-border-width-hairline) solid var(--fo-color-frame);
		background: var(--fo-color-surface);
		font-size: var(--fo-font-size-md);
		pointer-events: auto;
		overflow-wrap: anywhere;
	}

	a {
		font-weight: var(--fo-font-weight-semibold);
	}

	@media print {
		.toast {
			display: none;
		}
	}
</style>
