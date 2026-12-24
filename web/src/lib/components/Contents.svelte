<script lang="ts">
	import { pageHref } from '#lib/manual.ts';
	import type { Section } from '#lib/types.ts';

	/**
	 * A manual's headings, indented by level, each linked to the reader. `current` marks the
	 * headings that the open page falls under. `depth` leaves out the levels below it.
	 */
	let {
		manualId,
		sections,
		current = [],
		depth = Infinity,
		pages = false
	}: {
		manualId: string;
		sections: Section[];
		current?: string[];
		depth?: number;
		pages?: boolean;
	} = $props();

	const shown = $derived(sections.filter((section) => section.level <= depth));
	const innermost = $derived(shown.findLast((section) => current.includes(section.id))?.id);
</script>

<ol>
	{#each shown as section (section.id)}
		<li
			class={{ part: section.level === 0, here: current.includes(section.id) }}
			style:--level={Math.max(section.level - 1, 0)}
		>
			<a
				href={pageHref(manualId, section.page, section.id)}
				aria-current={section.id === innermost ? 'location' : undefined}
			>
				{section.label}
			</a>
			{#if pages}<span class="muted">{section.page}</span>{/if}
		</li>
	{/each}
</ol>

<style>
	ol {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.1875rem 0 0.1875rem calc(var(--level) * 1rem);
	}

	li.part {
		margin-top: 0.75rem;
		font-weight: 600;
	}

	li.part:first-child {
		margin-top: 0;
	}

	a {
		color: inherit;
		text-decoration: none;
		overflow-wrap: anywhere;
	}

	a:hover {
		text-decoration: underline;
	}

	.here > a {
		color: var(--accent);
	}

	a[aria-current] {
		font-weight: 600;
	}
</style>
