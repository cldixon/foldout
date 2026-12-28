<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { byService, readSmr, WAY, type SmrCodes, type Way } from '#lib/smr.ts';
	import type { PageData } from './$types';

	/** What the codes in the parts lists say about getting this part, and who may replace it. */
	let { places, passages }: Pick<PageData, 'places' | 'passages'> = $props();

	const unique = <T,>(list: T[]) => [...new Set(list)];
	const services: (keyof SmrCodes)[] = ['army', 'air_force', 'usmc'];

	/** Rows of one part with the same codes say the same, so they are told once. */
	const groups = $derived(
		Array.from(
			Map.groupBy(places, (p) =>
				JSON.stringify([p.manualId, p.partNumber, p.cagec, ...services.map((s) => p.smr[s])])
			),
			([key, rows]) => {
				const { manualId, manual, partNumber, cagec, smr } = rows[0];
				const listed = places.filter(
					(p) => p.manualId === manualId && p.partNumber === partNumber && p.cagec === cagec
				);
				return {
					key,
					manualId,
					manual,
					partNumber,
					cagec,
					figures: unique(rows.map((p) => p.figure).filter(Boolean)),
					/** One row can lack the stock number that another row of the same part has. */
					nsns: unique(listed.flatMap((p) => p.nsns)),
					wholes: unique(rows.flatMap((p) => p.breakdown.partOf.map((part) => part.partNumber))),
					stock: unique(
						rows.flatMap((p) =>
							p.breakdown.madeFrom.map((from) => from.stock?.partNumber ?? from.printed)
						)
					),
					contains: rows.some((p) => p.breakdown.contains.length > 0),
					ways: byService(smr, (meaning) => meaning.way),
					replace: byService(smr, (meaning) => meaning.replace),
					codes: byService(smr, (meaning) => meaning.code).map((said) => ({
						names: said.services,
						meaning: readSmr(said.value)
					}))
				};
			}
		)
	);
	const several = $derived({
		manuals: unique(places.map((p) => p.manualId)).length > 1,
		parts: unique(places.map((p) => `${p.partNumber} ${p.cagec}`)).length > 1
	});
	type Group = (typeof groups)[number];

	const label = (group: Group) =>
		[
			several.parts ? `${group.partNumber}, maker ${group.cagec}` : '',
			several.manuals ? group.manual : '',
			group.figures.length > 0
				? `In ${group.figures.length > 1 ? 'figures' : 'figure'} ${group.figures.join(', ')}`
				: 'Not in a figure'
		]
			.filter(Boolean)
			.join(' · ');
</script>

{#snippet steps(group: Group, way: Way)}
	{#if way === 'order' || way === 'not-stocked'}
		{#if group.nsns.length > 0}
			Order it by stock number <span class="mono">{group.nsns.join(' or ')}</span>.
		{:else if way === 'order'}
			The code says to order it by stock number, but this manual does not print one.
			{#if passages[group.manualId].missingNumber}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a href={passages[group.manualId].missingNumber}>What the manual says to do until it has one</a>
			{/if}
		{:else}
			{@render byNumber(group)}
		{/if}
	{:else if way === 'salvage'}
		If there is none in salvage, order it by {@render numbers(group)}.
	{:else if way === 'kit'}
		It is not ordered by itself. Order the complete kit.
	{:else if way === 'make'}
		{#if group.stock.length > 0}
			Make it from bulk material <span class="mono">{group.stock.join(' or ')}</span>. The amount is
			given below, where the manual prints it.
		{:else}
			It is made from bulk material. The manual does not say which.
		{/if}
	{:else if way === 'assemble'}
		{group.contains
			? 'Get the parts it contains, listed below, and put them together.'
			: 'Get the parts it is made of and put them together.'}
	{:else if way === 'order-above'}
		{#if group.wholes.length > 0}
			It is not ordered by itself. Order
			{#each group.wholes as whole, i (whole)}{i > 0 ? ' or ' : ''}<span class="mono">{whole}</span
				>{/each}, the next assembly up.
		{:else}
			It is not ordered by itself. The parts list does not say which assembly it belongs to.
		{/if}
	{:else if way === 'drawing'}
		The code says nothing about ordering the part itself.
	{/if}
{/snippet}

{#snippet numbers(group: Group)}
	maker code <span class="mono">{group.cagec}</span> and part number
	<span class="mono">{group.partNumber}</span>{/snippet}

{#snippet byNumber(group: Group)}
	Order it by {@render numbers(group)}.
{/snippet}

<section aria-labelledby="get">
	<h2 id="get">How to get it</h2>
	{#each groups as group (group.key)}
		<Card.Root class="card">
			{#if groups.length > 1}<p class="eyebrow">{label(group)}</p>{/if}
			{#each group.ways as { services: names, value: way } (way)}
				<h3>{names ? `${names}: ` : ''}{WAY[way]}</h3>
				<p>{@render steps(group, way)}</p>
			{:else}
				<p>The manual prints no code that says how to get this part.</p>
			{/each}
			{#if group.nsns.length === 0}<p><strong>No stock number in this manual.</strong></p>{/if}
			{#each group.replace as { services: names, value } (value)}
				{#if value}<p>{names ? `${names}: ` : ''}{value}</p>{/if}
			{/each}

			{#if group.codes.length > 0}
				<div class="codes">
					<p class="eyebrow">
						What the {group.codes.length > 1 ? 'codes say' : 'code says'}
					</p>
					<dl>
						{#each group.codes as { names, meaning } (meaning.code)}
							<dt>
								<span class="mono">{meaning.code}</span>
								<span class="muted">{names || 'Every service'}</span>
							</dt>
							<dd>
								{[meaning.source, meaning.replace, meaning.repair].filter(Boolean).join(' ')}
								{#if meaning.unread.length > 0}
									<span class="muted">{meaning.unread.join(' ')}</span>
								{/if}
							</dd>
						{/each}
					</dl>
					{#if passages[group.manualId].code}
						<p class="link">
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a href={passages[group.manualId].code}>How the manual explains these codes</a>
						</p>
					{/if}
				</div>
			{/if}
		</Card.Root>
	{/each}
</section>

<style>
	section :global(.card + .card) {
		margin-top: -1px;
	}

	h3 {
		margin: 0 0 var(--fo-space-1);
	}

	p {
		margin: 0 0 var(--fo-space-2);
		overflow-wrap: anywhere;
	}

	section :global(.card),
	dl {
		font-size: var(--fo-font-size-md);
	}

	section :global(.card .eyebrow) {
		font-size: var(--fo-font-size-label);
	}

	.codes {
		margin-top: var(--fo-space-3);
		padding-top: var(--fo-space-3);
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	dl {
		display: grid;
		grid-template-columns: minmax(7rem, max-content) minmax(0, 1fr);
		gap: var(--fo-space-2) var(--fo-space-5);
		margin: 0;
	}

	dt span {
		display: block;
	}

	dt .muted {
		font-size: var(--fo-font-size-xs);
	}

	dd {
		margin: 0;
	}

	.link {
		margin: var(--fo-space-2) 0 0;
	}

	@media (max-width: 36rem) {
		dl {
			grid-template-columns: minmax(0, 1fr);
			gap: 0;
		}

		dd {
			margin-bottom: var(--fo-space-3);
		}

		dt span {
			display: inline;
		}
	}
</style>
