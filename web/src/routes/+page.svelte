<script lang="ts">
	import { resolve } from '$app/paths';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import HomeJobs from '#lib/components/HomeJobs.svelte';
	import ManualCard from '#lib/components/ManualCard.svelte';
	import OpenRounds from '#lib/components/OpenRounds.svelte';
	import Recents from '#lib/components/Recents.svelte';
	import { connectionsHref } from '#lib/connections.ts';
	import { count, plural, searchHref } from '#lib/manual.ts';
	import { openPalette } from '#lib/state/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const total = (type: string) => data.manuals.reduce((sum, manual) => sum + count(manual, type), 0);
	const totals = $derived(
		[
			[data.manuals.length, 'manual'],
			[total('section'), 'section'],
			[total('figure'), 'figure'],
			[total('part_row'), 'part'],
			[total('table'), 'table'],
			[total('notice'), 'warning and note']
		] as const
	);
	const withParts = $derived(data.manuals.filter((manual) => count(manual, 'part_row') > 0).length);
	/** Things worth trying, each of which the library can answer. */
	const tries = ['MS24524-22', '5930-01-376-2001', 'battery charging', 'control box', 'lockout'];
</script>

<svelte:head><title>Foldout</title></svelte:head>

<div class="page">
	<section class="find on-chrome masthead" aria-labelledby="find">
		<h1 id="find">Find it in your manuals</h1>
		<form action={resolve('/search')} role="search">
			<input
				class="field"
				type="search"
				name="q"
				aria-label="Search manuals, parts, figures and sections"
				placeholder="Part number, stock number, figure, section or words"
				onfocus={(event) => {
					event.currentTarget.blur();
					openPalette();
				}}
			/>
			<button class="field primary">Search</button>
		</form>
		<p class="tries small">
			<span class="muted">Try</span>
			{#each tries as q (q)}
				<a class="chip" href={searchHref(q)}>{q}</a>
			{/each}
		</p>
	</section>

	<OpenRounds />

	<section aria-labelledby="recent">
		<h2 id="recent">Pick up where you left off</h2>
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
				<li><ManualCard {manual} /></li>
			{/each}
		</ul>
		<p class="totals muted small">
			In the library:
			{totals
				.filter(([n]) => n > 0)
				.map(([n, word]) => plural(n, word))
				.join(' · ')}
		</p>
	</section>

	<div class="pair">
		<section aria-labelledby="shared">
			<h2 id="shared">Shared across manuals</h2>
			<div class="card small">
				{#if data.connections}
					{const { common, shared, cited, missing } = $derived(data.connections)}
					<ul class="ties">
						<li>
							<a href="{connectionsHref()}#shared">
								{shared > 0 ? plural(shared, 'part') : 'No parts'} shared between manuals
							</a>
							{#if withParts < 2}
								<span class="muted">
									{withParts === 1 ? 'Only one manual has' : 'No manual has'} a parts list so far.
								</span>
							{/if}
						</li>
						<li>
							<a href="{connectionsHref()}#within">
								{common > 0 ? plural(common, 'part') : 'No parts'} used in more than one figure
							</a>
							<span class="muted">These may be worth keeping in stock.</span>
						</li>
						<li>
							<a href="{connectionsHref()}#publications">
								{cited > 0 ? plural(cited, 'publication') : 'No publications'} cited by these manuals
							</a>
							{#if cited > 0}
								<span class="muted">
									{missing === 0 ? 'All are' : missing === cited ? 'None is' : `${missing} are not`} in
									your library.
								</span>
							{/if}
						</li>
					</ul>
				{:else}
					<p>
						<a href={connectionsHref()}>
							See the parts that manuals share and the publications they cite
						</a>
					</p>
				{/if}
			</div>
		</section>

		<section aria-labelledby="agents">
			<h2 id="agents">Agents can read this library</h2>
			<div class="card small">
				<p>
					Claude and other agents search these manuals, read sections with their warnings, look at
					figures and look up parts through the library's MCP server.
				</p>
				{#if data.mcpUrl}
					<p class="endpoint">
						<code class="mono">{data.mcpUrl}</code>
						<CopyLink href={data.mcpUrl} label="Copy" />
					</p>
				{/if}
				<p><a href={resolve('/agents')}>How to connect an agent</a></p>
			</div>
		</section>
	</div>
</div>

<style>
	.find {
		margin-top: calc(-1 * var(--fo-space-6));
		padding: var(--fo-space-12) 0 var(--fo-space-10);
	}

	.find > * {
		max-width: 46rem;
	}

	/* Each part of the page opens with a firm line. */
	section:not(.find) {
		margin-top: var(--fo-space-10);
		border-top: var(--fo-border-width-strong) solid var(--fo-color-edge);
	}

	section > :global(h2),
	.head h2 {
		margin-top: var(--fo-space-3);
	}

	form {
		display: flex;
		gap: var(--fo-space-2);
		margin: var(--fo-space-4) 0 var(--fo-space-3);
	}

	input {
		flex: 1;
		padding: var(--fo-space-3) var(--fo-space-4);
		font-size: var(--fo-font-size-body);
	}

	form button {
		padding-inline: var(--fo-space-6);
	}

	.tries {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2);
	}

	.tries a {
		font-family: var(--fo-font-mono);
		font-size: var(--fo-font-size-xs);
		text-decoration: none;
	}

	.tries a:hover {
		border-color: var(--fo-color-frame);
		color: var(--fo-color-ink);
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

	.totals {
		margin: var(--fo-space-3) 0 0;
	}

	.pair {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(22rem, 100%), 1fr));
		gap: 0 var(--fo-space-8);
	}

	.card p:last-child {
		margin-bottom: 0;
	}

	.ties {
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.ties li + li {
		margin-top: var(--fo-space-2);
	}

	.ties span {
		display: block;
	}

	.endpoint {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-1) var(--fo-space-2);
		padding: var(--fo-space-2) var(--fo-space-3);
		background: var(--fo-color-sunken);
	}

	.endpoint code {
		overflow-wrap: anywhere;
	}

	@media (max-width: 40rem) {
		.find {
			padding-block: var(--fo-space-8) var(--fo-space-6);
		}

		form button {
			padding-inline: var(--fo-space-4);
		}
	}
</style>
