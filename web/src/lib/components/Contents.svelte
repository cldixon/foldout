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
		margin: 0 0 var(--fo-space-2);
		padding-left: var(--fo-space-3);
	}

	a {
		display: block;
		padding: var(--fo-space-1) var(--fo-space-3);
		border-left: var(--fo-border-width-strong) solid transparent;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	ol ol a {
		color: var(--fo-color-muted);
	}

	a:hover {
		color: var(--fo-color-ink);
		text-decoration: underline 1px;
	}

	.number {
		display: block;
		color: var(--fo-color-muted);
		font: var(--fo-font-size-label) / var(--fo-line-height-body) var(--fo-font-mono);
		text-transform: uppercase;
	}

	.aside > a {
		color: var(--fo-color-muted);
	}

	a.here {
		font-weight: var(--fo-font-weight-semibold);
	}

	/* The place that is open is marked like an open tab. */
	a[aria-current] {
		border-color: var(--fo-color-focus);
		color: var(--fo-color-ink);
		font-weight: var(--fo-font-weight-semibold);
	}
</style>
