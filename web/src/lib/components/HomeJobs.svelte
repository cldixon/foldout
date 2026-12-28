<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { resolve } from '$app/paths';
	import { plural } from '#lib/manual.ts';
	import { ago } from '#lib/state/recents.svelte.ts';
	import { jobs } from '#lib/state/jobs.svelte.ts';

	/** The jobs changed last, for the home page. It is left out until there is one. */
	const list = $derived([...jobs.list].sort((a, b) => b.at - a.at).slice(0, 3));
</script>

{#if list.length > 0}
	<section aria-labelledby="jobs">
		<h2 id="jobs"><a href={resolve('/jobs')}>Jobs</a></h2>
		<ul class="cards">
			{#each list as job (job.id)}
				<li>
					<Card.Root class="card" href={resolve('/jobs/[id]', { id: job.id })}>
						<p class="eyebrow">{job.id === jobs.current ? 'Current job · ' : ''}{ago(job.at)}</p>
						<strong>{job.title}</strong>
						<span class="muted small">
							{plural(job.parts.length, 'part')} · {job.refs.length} pinned
						</span>
					</Card.Root>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	h2 a {
		text-decoration: none;
	}

	h2 a:hover {
		text-decoration: underline;
	}

	li > :global(.card) {
		display: grid;
		align-content: start;
		gap: 0.125rem;
		padding: var(--fo-space-3) var(--fo-space-4);
		overflow-wrap: anywhere;
	}
</style>
