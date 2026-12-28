<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { progressText } from '#lib/rounds.ts';
	import { ago } from '#lib/state/recents.svelte.ts';
	import { loadRounds, rounds, roundsChanged } from '#lib/state/rounds.svelte.ts';

	/**
	 * The rounds that were started on this device, to go on with. `manualId` keeps it to one manual,
	 * and `except` leaves out the list that is open. Nothing is shown until there is one.
	 */
	let { manualId, except }: { manualId?: string; except?: string } = $props();

	$effect(loadRounds);

	const list = $derived(
		rounds.list
			.filter((r) => (!manualId || r.manualId === manualId) && r.href !== except)
			.slice(0, 6)
	);
</script>

<svelte:window onstorage={roundsChanged} />

{#if list.length > 0}
	<section class="no-print" aria-labelledby="rounds">
		<h2 id="rounds">Rounds you started</h2>
		<ul class="cards">
			{#each list as round (round.href)}
				<li>
					<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
					<Card.Root class="card" href={round.href}>
						<p class="eyebrow">{progressText(round.progress)} · {ago(round.at)}</p>
						<strong>{[round.machine, round.about].filter(Boolean).join(' · ') || 'Schedule'}</strong>
						{#if !manualId}<span class="muted small">{round.manual}</span>{/if}
					</Card.Root>
				</li>
			{/each}
		</ul>
	</section>
{/if}

<style>
	section {
		margin-bottom: var(--fo-space-5);
	}

	li > :global(.card) {
		display: grid;
		align-content: start;
		gap: 0.125rem;
		padding: var(--fo-space-3) var(--fo-space-4);
		overflow-wrap: anywhere;
	}
</style>
