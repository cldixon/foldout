<script lang="ts">
	import { ago, forgetRecents, loadRecents, recents } from '#lib/state/recents.svelte.ts';

	/**
	 * What was opened lately, newest first. `manualId` keeps it to one manual. The list is kept in
	 * this browser, because there are no accounts to keep it with.
	 */
	let {
		manualId,
		limit = 6,
		heading
	}: { manualId?: string; limit?: number; heading?: string } = $props();

	$effect(loadRecents);

	const list = $derived(
		recents.list
			.filter((r) => !manualId || (r.manualId === manualId && r.kind !== 'manual'))
			.slice(0, limit)
	);
	const KIND = { manual: 'Manual', section: 'Section', figure: 'Figure', part: 'Part' };
</script>

{#if !recents.ready}
	<p class="muted small">&nbsp;</p>
{:else if list.length === 0 && heading}
	<!-- Under a heading of its own, an empty list is left out altogether. -->
{:else if list.length === 0}
	<p class="planned small">
		{manualId ? 'What you open in this manual' : 'Manuals, sections, figures and parts that you open'}
		will be listed here, so you can get back to them. The list is kept in this browser only.
	</p>
{:else}
	{#if heading}<h2>{heading}</h2>{/if}
	<ul class="cards">
		{#each list as item (item.href)}
			<li>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="card" href={item.href}>
					<span class="eyebrow">{KIND[item.kind]} · {ago(item.at)}</span>
					<strong>{item.title}</strong>
					<span class="muted small">{item.detail}</span>
				</a>
			</li>
		{/each}
	</ul>
	{#if !manualId}
		<p class="note muted small">
			Kept in this browser only.
			<button class="quiet" onclick={forgetRecents}>Clear</button>
		</p>
	{/if}
{/if}

<style>
	.cards {
		grid-template-columns: repeat(auto-fill, minmax(15rem, 1fr));
	}

	.card {
		display: grid;
		align-content: start;
		gap: 0.125rem;
		padding: var(--fo-space-3) var(--fo-space-4);
	}

	.eyebrow {
		margin: 0;
	}

	strong {
		overflow-wrap: anywhere;
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
	}

	.note {
		margin: var(--fo-space-2) 0 0;
	}
</style>
