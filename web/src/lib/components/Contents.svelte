<script lang="ts">
	import { readHref } from '#lib/manual.ts';
	import type { UnitSummary } from '#lib/types.ts';

	/**
	 * A manual's contents: its units and, under the open one or under all of them, their headings.
	 * `current` is the unit that is open and `section` the heading in sight.
	 */
	let {
		manualId,
		units,
		current,
		section,
		all = false
	}: {
		manualId: string;
		units: UnitSummary[];
		current?: string;
		section?: string;
		all?: boolean;
	} = $props();
</script>

<ol>
	{#each units as unit (unit.key)}
		{const here = $derived(unit.key === current)}
		<li class={{ aside: unit.implied && unit.sections.length === 0 }}>
			<a
				href={readHref(manualId, unit.key)}
				aria-current={here && !section ? 'location' : undefined}
				class={{ here }}
			>
				{#if unit.eyebrow}<span class="number">{unit.eyebrow}</span>{/if}
				{unit.title}
			</a>
			{#if (all || here) && unit.sections.length > 0}
				<ol>
					{#each unit.sections as inner (inner.id)}
						<li>
							<a
								href={readHref(manualId, unit.key, inner.id)}
								aria-current={here && inner.id === section ? 'location' : undefined}
							>
								{inner.label}
							</a>
						</li>
					{/each}
				</ol>
			{/if}
		</li>
	{/each}
</ol>

<style>
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	ol ol {
		margin: 0.125rem 0 0.5rem;
		padding-left: 0.75rem;
		border-left: 1px solid var(--line);
	}

	a {
		display: block;
		padding: 0.25rem 0.5rem;
		border-radius: 4px;
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	ol ol a {
		color: var(--muted);
	}

	a:hover {
		background: var(--accent-soft);
		color: var(--accent);
	}

	.number {
		display: block;
		color: var(--muted);
		font-size: 0.6875rem;
		font-weight: 600;
		letter-spacing: 0.06em;
	}

	.aside > a {
		color: var(--muted);
	}

	a.here {
		font-weight: 600;
	}

	a[aria-current] {
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}
</style>
