<script lang="ts">
	import { partHref, plural } from '#lib/manual.ts';
	import type { Component } from '#lib/server/assembly.ts';
	import type { PageData } from './$types';

	/** What a part is in, what is in it and what it is made from, at one place in a manual. */
	let { breakdown }: { breakdown: PageData['places'][number]['breakdown'] } = $props();

	/** How many parts of an assembly to show before the rest are asked for. */
	const FEW = 6;
	const first = $derived(breakdown.contains.slice(0, FEW));
	const rest = $derived(breakdown.contains.slice(FEW));

	const quantity = (part: Component) =>
		part.quantity === 'V' ? 'Varies' : part.quantity ? `${part.quantity} ×` : '';
</script>

{#snippet name(part: Component)}
	<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
	<a class="mono" href={part.href}>{part.partNumber}</a>
	<span>
		{part.description}
		{#if part.usableOn.length > 0}<span class="muted">({part.usableOn.join(', ')})</span>{/if}
	</span>
{/snippet}

{#snippet parts(list: Component[])}
	<ul>
		{#each list as part (part.id)}
			<li>
				<span class="mono muted count">{quantity(part)}</span>
				<span class="part">
					{@render name(part)}
					{#if part.hint}<span class="muted hint">{part.hint}</span>{/if}
				</span>
			</li>
		{/each}
	</ul>
{/snippet}

{#if breakdown.partOf.length > 0}
	<h3>Part of</h3>
	<ul>
		{#each breakdown.partOf as part (part.id)}
			<li><span class="part">{@render name(part)}</span></li>
		{/each}
	</ul>
{/if}

{#if breakdown.madeFrom.length > 0}
	<h3>Made from</h3>
	<ul>
		{#each breakdown.madeFrom as { stock, printed, amount }, i (i)}
			<li>
				<span class="part">
					{#if stock}
						{@render name(stock)}
					{:else}
						<span class="mono">{printed}</span>
						<span class="muted">Not in this manual’s list of bulk stock.</span>
					{/if}
					{#if amount}<span>Amount: {amount}</span>{/if}
					{#if stock}
						<span class="muted hint">
							{#each stock.nsns as nsn (nsn)}
								Stock number <a class="mono" href={partHref(nsn)}>{nsn}</a>
							{:else}
								No stock number in this manual
							{/each}
						</span>
					{/if}
				</span>
			</li>
		{/each}
	</ul>
{/if}

{#if breakdown.contains.length > 0 || breakdown.figure}
	<h3>
		{breakdown.contains.length > 0
			? `Contains ${plural(breakdown.contains.length, 'part')}`
			: 'Contains'}
		{#if breakdown.figure}
			<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
			<a class="figure" href={breakdown.figure.href}>Open its breakdown, figure {breakdown.figure.figure}</a>
		{/if}
	</h3>
	{@render parts(first)}
	{#if rest.length > 0}
		<details>
			<summary>{plural(rest.length, 'more part')}</summary>
			{@render parts(rest)}
		</details>
	{/if}
{/if}

<style>
	h3 {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-3);
		margin: var(--fo-space-3) 0 var(--fo-space-1);
		font-size: var(--fo-font-size-md);
	}

	.figure {
		font-weight: var(--fo-font-weight-regular);
	}

	ul {
		margin: 0;
		padding: 0;
		font-size: var(--fo-font-size-md);
		list-style: none;
	}

	li {
		display: flex;
		gap: var(--fo-space-2);
		padding: var(--fo-space-1) 0;
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	.count {
		flex: none;
		width: 3.25rem;
	}

	.part {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-3);
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.hint {
		font-size: var(--fo-font-size-sm);
	}

	summary {
		padding: var(--fo-space-1) 0;
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		font-size: var(--fo-font-size-md);
		cursor: pointer;
	}
</style>
