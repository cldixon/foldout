<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { blockHref } from '#lib/blocks.ts';
	import { manualHref } from '#lib/manual.ts';
	import { decodeRound, progressOf, progressText, type Check } from '#lib/rounds.ts';
	import type { PageProps } from './$types';

	/** A round that someone sent as a link, which holds all of it. Problems come first. */
	let { data }: PageProps = $props();

	/** Undefined until the browser has read it: what follows the "#" is never sent to the server. */
	let round = $state.raw<ReturnType<typeof decodeRound>>();
	$effect(() => {
		round = decodeRound(page.url.hash.slice(1));
	});

	const progress = $derived(
		round &&
			progressOf(
				round.checks.map((c) => c.id),
				Object.fromEntries(round.checks.map((c) => [c.id, c]))
			)
	);
	const groups = $derived(
		(
			[
				['Problems', 'problem'],
				['Not checked', ''],
				['OK', 'ok']
			] as const
		)
			.map(([label, state]) => ({
				label,
				state,
				checks: round?.checks.filter((check: Check) => check.state === state) ?? []
			}))
			.filter((group) => group.checks.length > 0)
	);
	const known = $derived(data.manuals.some((manual) => manual.id === round?.manualId));
	const title = $derived(round ? round.machine || round.about || 'Round' : 'Shared round');
</script>

<svelte:head>
	<title>{title} · Foldout</title>
	<meta name="robots" content="noindex" />
</svelte:head>

<div class="page">
	{#if round && progress}
		<p class="eyebrow">Shared round · read only</p>
		<h1>{title}</h1>
		{#if round.machine && round.about}<p class="about">{round.about}</p>{/if}
		<div class="toolbar">
			<p><strong>{progressText(progress)}</strong></p>
			<div class="no-print">
				<Button variant="outline" size="lg" onclick={() => window.print()}>Print</Button>
			</div>
		</div>
		<p class="muted">
			{#if round.by}Done by {round.by}.{/if}
			{#if round.at}
				Last marked {new Date(round.at).toLocaleString('en', {
					dateStyle: 'medium',
					timeStyle: 'short'
				})}.
			{/if}
			From
			{#if known}<a href={manualHref(round.manualId)}>{round.manual}</a>{:else}{round.manual}{/if},
			revision {round.revision}.
		</p>

		{#each groups as group (group.state)}
			<section aria-labelledby="group-{group.state || 'open'}">
				<h2 id="group-{group.state || 'open'}">
					{group.label} <span class="count">{group.checks.length}</span>
				</h2>
				<ul>
					{#each group.checks as check (check.id)}
						<li class={group.state}>
							<div>
								{check.text}
								{#if check.note}<p class="note">{check.note}</p>{/if}
							</div>
							{#if known}
								<Button variant="link" size="sm" class="quiet no-print" href={blockHref(check.id)}>
									In the manual<span class="sr-only">: {check.text}</span>
								</Button>
							{/if}
						</li>
					{/each}
				</ul>
			</section>
		{/each}
	{:else if round === null}
		<p class="eyebrow">Shared round</p>
		<h1>This link does not hold a round</h1>
		<p>
			It may have been cut short when it was sent. The whole round is in the link, so ask for it to be
			copied and sent again.
		</p>
		<p><a href={resolve('/library')}>Go to the library</a></p>
	{:else}
		<p class="eyebrow">Shared round</p>
		<h1 class="sr-only">Shared round</h1>
		<p class="muted">Opening the round…</p>
		<noscript><p>This page needs JavaScript.</p></noscript>
	{/if}
</div>

<style>
	.about {
		font-size: var(--fo-font-size-lg);
	}

	.count {
		color: var(--fo-color-muted);
		font: var(--fo-font-size-md) var(--fo-font-mono);
	}

	ul {
		margin: 0;
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-surface);
		list-style: none;
	}

	li {
		display: flex;
		gap: var(--fo-space-4);
		align-items: baseline;
		justify-content: space-between;
		padding: var(--fo-space-2) var(--fo-space-3);
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
		overflow-wrap: anywhere;
	}

	li + :global(li) {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	li :global(a) {
		flex: none;
	}

	.problem {
		box-shadow: inset var(--fo-border-width-marker) 0 var(--fo-color-danger);
	}

	.note {
		margin: var(--fo-space-1) 0 0;
		font-weight: var(--fo-font-weight-semibold);
		white-space: pre-line;
	}
</style>
