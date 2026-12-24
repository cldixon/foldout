<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Recents from '#lib/components/Recents.svelte';
	import { connectionsHref } from '#lib/connections.ts';
	import { manualHref, manualName, plural, sourcePageHref, TRUST } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const document = $derived(data.manual.document);
	const trust = $derived(TRUST[data.trust] ?? { label: data.trust, meaning: '' });
	const withheld = $derived(document.pages.filter((p) => !p.public));
	const reasons = $derived([...new Set(withheld.map((p) => p.reason).filter(Boolean))]);
	const loaded = $derived(
		data.manual.ingested_at
			? new Date(data.manual.ingested_at).toLocaleDateString('en', {
					day: 'numeric',
					month: 'long',
					year: 'numeric'
				})
			: null
	);
	const READ = [
		['section', 'section'],
		['paragraph', 'paragraph'],
		['notice', 'warning and note', 'warnings and notes'],
		['table', 'table'],
		['table_row', 'table row'],
		['figure', 'figure'],
		['figure_sheet', 'figure sheet'],
		['callout', 'callout'],
		['part_row', 'parts-list row'],
		['index_entry', 'index entry', 'index entries']
	];
</script>

<svelte:head><title>Details · {manualName(data.manual)}</title></svelte:head>

<div class="page details">
	<h1 class="sr-only">Details</h1>
	<nav class="local small" aria-label="On this page">
		<a href="#about">About</a>
		<a href="#parse">Parse and trust</a>
		<a href="#revisions">Revisions</a>
		<a href="#access">Access and sharing</a>
		<a href="#activity">Activity</a>
		<a href="#source">Source PDF</a>
	</nav>

	<div class="sections">
		<section aria-labelledby="about">
			<h2 id="about">About</h2>
			<dl class="facts">
				<dt>Title</dt>
				<dd>{document.title}</dd>
				{#each document.identifiers as { system, value } (system)}
					<dt>{system}</dt>
					<dd class="mono">{value}</dd>
				{/each}
				{#if document.publisher}
					<dt>Publisher</dt>
					<dd>{document.publisher}</dd>
				{/if}
				{#if document.equipment?.length}
					<dt>Covers</dt>
					<dd>
						{#each document.equipment as { model, description, nsn } (model)}
							<div>
								<strong>{model}</strong>, {description}
								{#if nsn}<span class="muted">NSN <span class="mono">{nsn}</span></span>{/if}
							</div>
						{/each}
					</dd>
				{/if}
				{#if data.cited && data.cited.total > 0}
					<dt>Cites</dt>
					<dd>
						<a href="{connectionsHref(id)}#publications">
							{plural(data.cited.total, 'publication')}, {data.cited.missing} not in your library
						</a>
					</dd>
				{/if}
				{#if document.rights.distribution_statement}
					<dt>Distribution</dt>
					<dd>{document.rights.distribution_statement}</dd>
				{/if}
				{#if document.rights.basis}
					<dt>Rights</dt>
					<dd>{document.rights.basis}</dd>
				{/if}
			</dl>
		</section>

		<section aria-labelledby="parse">
			<h2 id="parse">Parse and trust</h2>
			<p>
				<span class="chip">{trust.label}</span>
				{trust.meaning}
			</p>
			<dl class="facts">
				<dt>Read into</dt>
				<dd>
					{READ.filter(([type]) => data.shown[type])
						.map(([type, one, many]) => plural(data.shown[type], one, many))
						.join(', ')}
				</dd>
				{#if loaded}
					<dt>Loaded</dt>
					<dd>{loaded}</dd>
				{/if}
				{#if withheld.length > 0}
					<dt>Withheld</dt>
					<dd>
						{plural(withheld.length, 'page')} of the PDF {withheld.length === 1 ? 'is' : 'are'} not shown:
						{withheld.map((p) => p.page).join(', ')}.
						{#each reasons as reason (reason)}<div class="muted">{reason}</div>{/each}
					</dd>
				{/if}
			</dl>
			<div class="planned small">
				<p>
					<strong>Checks and corrections are not shown here yet.</strong> The parser tests each manual
					with rules (every callout has a part, references lead somewhere), and this is where the results
					and any corrections made by people will be listed.
				</p>
			</div>
		</section>

		<section aria-labelledby="revisions">
			<h2 id="revisions">Revisions</h2>
			<ol class="timeline">
				<li>
					<strong>{document.revision_label ?? document.revision}</strong>
					<span class="chip">Current</span>
					<div class="muted small">
						The only revision in the library{loaded ? `, loaded ${loaded}` : ''}.
					</div>
				</li>
			</ol>
			<div class="planned small">
				<p>
					<strong>The library holds one revision of each manual today.</strong> When a newer one is
					added, this is where you will see what changed between them, and be told about it.
				</p>
			</div>
		</section>

		<section aria-labelledby="access">
			<h2 id="access">Access and sharing</h2>
			<p>
				<span class="chip">Open library</span>
				This manual is public. Anyone with a link can open it, and so can any agent connected to the
				library.
			</p>
			<p class="share">
				<code class="mono">{page.url.origin}{manualHref(id)}</code>
				<CopyLink class="field" href={manualHref(id)} label="Copy link to this manual" />
			</p>
			<p class="muted small">
				Every chapter, figure, part and paragraph has a link of its own. Use “Copy link” where you are.
			</p>
			<div class="planned small">
				<p>
					<strong>Accounts and teams are not built yet.</strong> Private manuals, sharing with named
					people or a whole organisation, and who may edit will be managed here.
				</p>
			</div>
		</section>

		<section aria-labelledby="activity">
			<h2 id="activity">Activity</h2>
			<Recents manualId={id} limit={6} heading="Opened lately on this device" />
			<div class="planned small">
				<p>
					<strong>Usage is not recorded yet.</strong> Who opened this manual, what was searched for in
					it and what agents read from it will be shown here once there are accounts to attribute it to.
				</p>
			</div>
		</section>

		<section aria-labelledby="source">
			<h2 id="source">Source PDF</h2>
			<p>
				Everything in this manual was read from one PDF, and each piece keeps the page and place it
				came from. The PDF is there to check against, not to read from.
			</p>
			<dl class="facts">
				<dt>Pages</dt>
				<dd>
					{document.source.page_count}
					· <a href={sourcePageHref(id, 1)}>Browse the source pages</a>
				</dd>
				{#if document.source.sha256}
					<dt>SHA-256</dt>
					<dd class="mono small">{document.source.sha256}</dd>
				{/if}
				{#if document.schema_version}
					<dt>Schema</dt>
					<dd>{document.schema_version}</dd>
				{/if}
				<dt>Manual id</dt>
				<dd class="mono">{id}</dd>
			</dl>
			<p class="muted small">
				Agents cite this manual by its id. <a href={resolve('/agents')}>How agents connect</a>
			</p>
		</section>
	</div>
</div>

<style>
	.details {
		display: grid;
		grid-template-columns: 12rem minmax(0, 46rem);
		gap: var(--fo-space-12);
		align-items: start;
	}

	.local {
		position: sticky;
		top: 1rem;
		display: grid;
		gap: 0.125rem;
	}

	.local a {
		padding: var(--fo-space-1) 0;
		color: var(--fo-color-muted);
		text-decoration: none;
	}

	.local a:hover {
		color: var(--fo-color-ink);
		text-decoration: underline 1px;
	}

	section {
		padding-bottom: var(--fo-space-6);
		margin-bottom: var(--fo-space-6);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	section:last-child {
		border: 0;
	}

	h2 {
		margin-top: 0;
		font-size: var(--fo-font-size-xl);
	}

	section :global(h2 + h2),
	section :global(.cards) {
		margin-bottom: var(--fo-space-3);
	}

	section :global(h2:not([id])) {
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-md);
	}

	.facts {
		margin-bottom: var(--fo-space-4);
	}

	.timeline {
		margin: 0 0 var(--fo-space-4);
		padding: 0 0 0 var(--fo-space-4);
		border-left: var(--fo-border-width-strong) solid var(--fo-color-ink);
		list-style: none;
	}

	.share {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2) var(--fo-space-3);
	}

	.share code {
		padding: var(--fo-space-2) var(--fo-space-3);
		background: var(--fo-color-sunken);
	}

	@media (max-width: 52rem) {
		.details {
			grid-template-columns: minmax(0, 1fr);
			gap: var(--fo-space-4);
		}

		.local {
			position: static;
			display: flex;
			flex-wrap: wrap;
		}
	}
</style>
