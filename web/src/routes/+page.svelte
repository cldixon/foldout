<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Badge } from '#lib/components/ui/badge/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { resolve } from '$app/paths';
	import HomeJobs from '#lib/components/HomeJobs.svelte';
	import ManualCard from '#lib/components/ManualCard.svelte';
	import OpenRounds from '#lib/components/OpenRounds.svelte';
	import Recents from '#lib/components/Recents.svelte';
	import { plural, searchHref } from '#lib/manual.ts';
	import { openPalette } from '#lib/state/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	/** Things worth trying, each of which the library can answer. */
	const tries = ['MS24524-22', '5930-01-376-2001', 'battery charging', 'control box', 'lockout'];
</script>

<svelte:head><title>Foldout</title></svelte:head>

<div class="page">
	<section class="find on-feature" aria-labelledby="find">
		<h1 id="find">Find it in your manuals</h1>
		<form action={resolve('/search')} role="search">
			<Input
			
				type="search"
				name="q"
				aria-label="Search manuals, parts, figures and sections"
				placeholder="Part number, stock number, figure, section or words"
				onfocus={(event) => {
					event.currentTarget.blur();
					openPalette();
				}}
			/>
			<Button size="lg" type="submit">Search</Button>
		</form>
		<p class="tries small">
			<span class="muted">Try</span>
			{#each tries as q (q)}
				<Badge variant="secondary" class="chip" href={searchHref(q)}>{q}</Badge>
			{/each}
		</p>
	</section>

	<OpenRounds />

	<section aria-labelledby="recent">
		<h2 id="recent">Recent</h2>
		<Recents />
	</section>

	<HomeJobs />

	<section aria-labelledby="library">
		<div class="head">
			<h2 id="library">Library</h2>
			<span>
				<a href={resolve('/library/add')}>Add a manual</a>
				<a href={resolve('/library')}>All {plural(data.manuals.length, 'manual')}</a>
			</span>
		</div>
		<ul class="cards manuals">
			{#each data.manuals.slice(0, 6) as manual (manual.id)}
				<li><ManualCard {manual} covers={data.covers[manual.id]} /></li>
			{/each}
		</ul>
	</section>
</div>

<style>
	.find {
		padding: var(--fo-space-10) clamp(var(--fo-space-5), 5vw, 3.5rem);
	}

	.find > * {
		max-width: 45rem;
	}

	.find h1 {
		font-size: clamp(1.625rem, 3.4vw, 2.375rem);
	}

	section:not(.find) {
		margin-top: var(--fo-space-10);
	}

	section > :global(h2),
	.head h2 {
		margin-top: 0;
	}

	form {
		display: flex;
		gap: var(--fo-space-2);
		margin: var(--fo-space-4) 0 var(--fo-space-3);
	}

	form :global(input) {
		flex: 1;
		min-height: 3.5rem;
		padding: var(--fo-space-3) var(--fo-space-4);
		border-color: transparent;
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-paper);
		color: var(--fo-color-on-paper);
		font-size: 1.0625rem;
	}

	form :global(button) {
		padding-inline: var(--fo-space-7);
		border-color: var(--fo-color-highlight);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-highlight);
		color: var(--fo-color-on-highlight);
		font-size: var(--fo-font-size-body);
	}

	.tries {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2);
	}

	.tries :global(a) {
		font-family: var(--fo-font-mono);
		font-size: var(--fo-font-size-xs);
		text-decoration: none;
	}

	.tries :global(a) {
		border-radius: var(--fo-radius-md);
		color: var(--fo-color-ink);
	}

	.tries :global(a:hover) {
		border-color: var(--fo-color-feature-muted);
	}

	.head {
		display: flex;
		align-items: baseline;
		justify-content: space-between;
		gap: var(--fo-space-4);
	}

	.head a {
		margin-left: var(--fo-space-4);
		font-size: var(--fo-font-size-md);
	}

	.manuals {
		grid-template-columns: repeat(auto-fill, minmax(19rem, 1fr));
	}

	@media (max-width: 40rem) {
		.find {
			padding-block: var(--fo-space-8) var(--fo-space-6);
		}

		form :global(button) {
			padding-inline: var(--fo-space-4);
		}
	}
</style>
