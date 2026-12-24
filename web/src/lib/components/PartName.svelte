<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { PartLine } from '#lib/types.ts';

	/**
	 * What a row of a parts list says about its part: the name, and how it goes together with the
	 * rows around it. Lines at the left run down from an assembly along the parts in it.
	 */
	let {
		description,
		indent,
		usableOn = [],
		partOf = [],
		assembly = false,
		breakdown = null,
		hint = '',
		away = false,
		children
	}: Pick<PartLine, 'description' | 'indent'> &
		Partial<Pick<PartLine, 'usableOn' | 'partOf' | 'assembly' | 'breakdown' | 'hint'>> & {
			/** True when the assembly's own row is not in sight, so that this one names it. */
			away?: boolean;
			/** Anything else to say about the part. */
			children?: Snippet;
		} = $props();

	const whole = $derived([...new Set(partOf.map((parent) => parent.partNumber))].join(' or '));
</script>

<div class="name" style:--indent={indent}>
	{#each { length: indent }, i (i)}
		<span class={['line', { last: i === indent - 1 }]} style:--at={i} aria-hidden="true"></span>
	{/each}
	<!-- The names are printed without spaces, so a narrow column may break them after a comma. -->
	<span class={{ whole: assembly }}
		>{#each description.split(/(?<=,)/) as word, i (i)}{word}<wbr />{/each}</span
	>
	{#if usableOn.length > 0}
		<span class="muted">({usableOn.join(', ')})</span>
	{/if}
	{#if assembly}
		<span class="about muted">
			Assembly{#if breakdown},
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={breakdown.href} onclick={(event) => event.stopPropagation()}
					>parts in figure {breakdown.figure}</a
				>{/if}
		</span>
	{/if}
	{#if whole}
		<span class={away ? 'about muted' : 'sr-only'}>Part of {whole}</span>
	{/if}
	{#if hint}<span class="about muted">{hint}</span>{/if}
	{@render children?.()}
</div>

<style>
	.name {
		--step: 0.875rem;
		position: relative;
		padding-left: calc(var(--indent) * var(--step));
	}

	/* The lines reach over the padding of the cell, so that they join from row to row. */
	.line {
		position: absolute;
		top: -0.625rem;
		bottom: -0.625rem;
		left: calc(var(--at) * var(--step) + 0.125rem);
		border-left: var(--fo-border-width-hairline) solid var(--fo-color-muted);
	}

	.last::after {
		content: '';
		position: absolute;
		top: 1.175rem;
		width: 0.375rem;
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-muted);
	}

	.whole {
		font-weight: var(--fo-font-weight-semibold);
	}

	.about {
		display: block;
		font-size: var(--fo-font-size-xs);
	}
</style>
