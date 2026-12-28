<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { fileHref } from '#lib/blocks.ts';
	import type { JobRef } from '#lib/jobs.ts';
	import { plural, readHref } from '#lib/manual.ts';
	import { withReferences } from '#lib/reader.ts';
	import { showSource, ui } from '#lib/state/ui.svelte.ts';
	import type { ReaderNode, SourceRegion } from '#lib/types.ts';
	import AddToJob from './AddToJob.svelte';
	import CopyLink from './CopyLink.svelte';
	import Drawing from './Drawing.svelte';
	import Notice from './Notice.svelte';
	import PartsTable from './PartsTable.svelte';

	/**
	 * A unit of a manual, drawn as the app's own content. Each piece can show the page of the PDF
	 * that it was read from, and has an address of its own.
	 */
	let {
		manualId,
		unit,
		nodes,
		pinned = false
	}: { manualId: string; unit: string; nodes: ReaderNode[]; pinned?: boolean } = $props();

	function label(node: ReaderNode): string {
		switch (node.kind) {
			case 'heading':
				return 'This heading';
			case 'notice':
				return `This ${node.severity}`;
			case 'table':
				return node.number ? `Table ${node.number}` : 'This table';
			case 'figure':
				return `Figure ${node.figure}`;
			case 'parts':
				return 'This parts list';
			case 'index':
				return 'This index';
			case 'form':
				return 'This form';
			default:
				return 'This paragraph';
		}
	}

	function source(node: { id: string; source: SourceRegion[] }, what: string) {
		showSource({
			manualId,
			page: node.source[0].page,
			regions: node.source,
			label: what,
			link: readHref(manualId, unit, node.id)
		});
	}

	/** What a job can hold on to: a heading, a table or a figure. */
	function pin(node: ReaderNode): JobRef | undefined {
		const place = {
			id: node.id,
			manualId,
			page: node.source[0]?.page ?? 0,
			href: readHref(manualId, unit, node.id)
		};
		if (node.kind === 'heading') {
			return { ...place, kind: 'section', title: `${node.eyebrow} ${node.text}`.trim() };
		}
		if (node.kind === 'table') {
			const title = [node.number && `Table ${node.number}`, node.title].filter(Boolean).join('. ');
			return { ...place, kind: 'table', title: title || 'Table' };
		}
		if (node.kind === 'figure') {
			const title = `Figure ${node.figure}. ${node.title}`;
			return { ...place, kind: 'figure', title, href: node.href };
		}
	}

	const pages = (regions: SourceRegion[]) => {
		const first = regions[0].page;
		const last = regions[regions.length - 1].page;
		return last > first ? `pp. ${first}–${last}` : `p. ${first}`;
	};
</script>

{#snippet tools(node: ReaderNode)}
	{#if node.source.length > 0}
		<span class="tools">
			<Button variant="link" size="sm"
			 class="quiet"
				title="View on the source page"
				onclick={() => source(node, label(node))}
			>
				<span class="sr-only">View on source page,</span>
				{pages(node.source)}
			</Button>
			<CopyLink href={readHref(manualId, unit, node.id)} label="Link" />
			<AddToJob pin={pin(node)} />
		</span>
	{/if}
{/snippet}

<!-- While the source drawer is open, every piece offers its page, to check one after another. -->
<div class={['nodes', { pinned: pinned || ui.source !== null }]}>
	{#each nodes as node (node.id)}
		<div class="node {node.kind}" id={node.id}>
			{#if node.kind === 'heading'}
				{#if node.level === 1}
					{#if node.eyebrow}<p class="eyebrow">{node.eyebrow}</p>{/if}
					<h1>{node.text}</h1>
				{:else if node.level === 2}
					<h2>{node.text}</h2>
				{:else}
					<h3>{node.text}</h3>
				{/if}
			{:else if node.kind === 'para'}
				<div class="para" style:--depth={Math.max(node.depth - 1, 0)}>
					{#if node.marker}<span class="marker">{node.marker}</span>{/if}
					{#if node.term}
						<p><strong>{node.term}</strong>{node.text ? ' — ' : ''}{node.text}</p>
					{:else if node.grid}
						<div class="scroll-x">
							<Table.Root class="layout">
								<Table.Body>
									{#each node.grid as row, r (r)}
										<Table.Row>
											{#each row as cell, c (c)}<Table.Cell>{cell}</Table.Cell>{/each}
										</Table.Row>
									{/each}
								</Table.Body>
							</Table.Root>
						</div>
					{:else}
						<p class={{ emphasis: node.emphasis }}>
							{#each withReferences(node.text, node.refs) as part, i (i)}
								{#if part.ref?.href}
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
									<a href={part.ref.href}>{part.text}</a>
								{:else if part.ref}
									<span class="missing" title="The manual refers to this, but it was not found"
										>{part.text}</span
									>
								{:else}{part.text}{/if}
							{/each}
						</p>
					{/if}
				</div>
			{:else if node.kind === 'notice'}
				<Notice severity={node.severity} text={node.text} />
			{:else if node.kind === 'table'}
				{const width = $derived(Math.max(...node.rows.map((row) => row.cells.length), 1))}
				<figure class="table">
					<figcaption>
						{#if node.number}<span class="muted">Table {node.number}</span>{/if}
						{node.title}
					</figcaption>
					<div class="scroll-x sheet-table">
						<Table.Root class="grid">
							<Table.Body>
								{#each node.rows as row (row.id)}
									<Table.Row id={row.id} class={row.kind}>
										{#if row.kind === 'notice'}
											<Table.Cell colspan={width} class="warn">
												<Notice severity={row.severity ?? 'note'} text={row.cells[0]} />
											</Table.Cell>
										{:else if row.kind === 'heading'}
											<Table.Head colspan={width} scope="colgroup">{row.cells.join(' ')}</Table.Head>
										{:else}
											{#each row.cells as cell, c (c)}
												{const span = $derived(
													c === row.cells.length - 1 ? width - row.cells.length + 1 : 1
												)}
												{#if row.kind === 'header'}
													<Table.Head scope="col" colspan={span}>{cell}</Table.Head>
												{:else}
													<Table.Cell
														colspan={span}
														style={c === 0 && row.depth
															? `padding-left: ${0.75 + row.depth}rem`
															: undefined}>{cell}</Table.Cell
													>
												{/if}
											{/each}
										{/if}
									</Table.Row>
								{/each}
							</Table.Body>
						</Table.Root>
					</div>
				</figure>
			{:else if node.kind === 'figure'}
				<figure class="drawing">
					{#if node.sheets.length === 1 && node.sheets[0].image}
						{const only = $derived(node.sheets[0])}
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a
							href={node.href}
							class="single"
							style:max-width="{(only.crop[2] - only.crop[0]) * 1.5}px"
							aria-label="Open figure {node.figure}"
						>
							<Drawing src={fileHref(manualId, only.image!)} full={only.viewBox} crop={only.crop} />
						</a>
					{:else if node.sheets.length > 0}
						<ol class="sheets">
							{#each node.sheets as sheet (sheet.sheet)}
								<li>
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
									<a href={sheet.href} aria-label="Sheet {sheet.sheet}">
										{#if sheet.image}
											<span class="thumb">
												<Drawing
													src={fileHref(manualId, sheet.image)}
													full={sheet.viewBox}
													crop={sheet.crop}
												/>
											</span>
										{:else}
											<span class="withheld">Withheld</span>
										{/if}
										<span class="muted">Sheet {sheet.sheet}</span>
									</a>
								</li>
							{/each}
						</ol>
					{:else}
						<p class="planned small">This drawing is withheld from the open library.</p>
					{/if}
					<figcaption>
						<span>
							<span class="muted">Figure {node.figure}</span>
							{node.title}
						</span>
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a href={node.href} class="open">
							{node.callouts > 0
								? `Open with its ${plural(node.callouts, 'callout')} and parts`
								: 'Open figure'}
						</a>
					</figcaption>
				</figure>
			{:else if node.kind === 'parts'}
				<section class="parts">
					<h3>
						<span class="muted">Parts list</span>
						{node.title}
						{#if node.href}
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a class="open" href={node.href}>Open with figure {node.figure}</a>
						{/if}
					</h3>
					<PartsTable rows={node.rows} />
				</section>
			{:else if node.kind === 'index'}
				<p class="muted small">
					{plural(node.entries.length, 'entry', 'entries')}, by {node.by.toLowerCase()}. Each leads to
					the part on its drawing.
				</p>
				<ul class="index">
					{#each node.entries as entry (entry.id)}
						<li id={entry.id}>
							<span class="mono">{entry.number}</span>
							<span class="refs">
								{#each entry.refs as ref, i (i)}
									{#if ref.href}
										<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
										<a href={ref.href}>{ref.label}</a>
									{:else}
										<span class="muted">{ref.label}</span>
									{/if}
								{/each}
							</span>
						</li>
					{/each}
				</ul>
			{:else if node.kind === 'form'}
				<Card.Root class="card form">
					<p>
						<strong>Form.</strong> Shown as its original page.
					</p>
					<Button variant="outline" size="lg" onclick={() => source(node, 'This form')}>
						View page {node.source[0]?.page}
					</Button>
				</Card.Root>
			{/if}
			{@render tools(node)}
		</div>
	{/each}
</div>

<style>
	.nodes {
		--tools: 7.5rem;
	}

	.node {
		position: relative;
		margin: 0 0 var(--fo-space-3);
	}

	.node:target {
		background: var(--fo-color-highlight-soft);
		box-shadow: 0 0 0 0.375rem var(--fo-color-highlight-soft);
	}

	/* The small actions sit in the margin and show for the piece under the pointer. */
	.tools {
		position: absolute;
		top: 0.125rem;
		left: calc(100% + 3.25rem);
		display: flex;
		flex-wrap: wrap;
		width: var(--tools);
		opacity: 0;
	}

	.node:hover > .tools,
	.node:focus-within > .tools,
	.pinned .tools {
		opacity: 1;
	}

	/* What is pinned to the job says so without being pointed at. */
	.tools:has(:global([aria-pressed='true'])) {
		opacity: 1;
	}

	@media (hover: none) {
		.tools {
			opacity: 1;
		}
	}

	.heading {
		margin: 0;
	}

	.heading h1 {
		margin-bottom: var(--fo-space-5);
		font-size: clamp(1.25rem, 1rem + 1.6vw, 1.625rem);
	}

	.heading h2 {
		margin: 2.25rem 0 var(--fo-space-3);
		font-size: var(--fo-font-size-xl);
	}

	.heading h3 {
		margin: var(--fo-space-6) 0 var(--fo-space-2);
	}

	.heading:first-child h2 {
		margin-top: 0;
	}

	.heading .tools {
		top: auto;
		bottom: 0.125rem;
	}

	.para {
		display: flex;
		min-width: 0;
		gap: var(--fo-space-3);
		padding-left: calc(var(--depth) * 1.5rem);
	}

	.para > .scroll-x {
		min-width: 0;
	}

	.marker {
		flex: none;
		min-width: 1.75rem;
		color: var(--fo-color-muted);
		font-variant-numeric: tabular-nums;
	}

	.para p {
		margin: 0;
		min-width: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.emphasis {
		font-weight: var(--fo-font-weight-semibold);
	}

	.missing {
		text-decoration: underline dotted var(--fo-color-muted);
	}

	/* Text that the manual sets in columns without calling it a table, such as an equation's terms. */
	.layout {
		border-collapse: collapse;
		font-size: var(--fo-font-size-md);
	}

	:global(table.layout td) {
		padding: 0.125rem var(--fo-space-4) 0.125rem 0;
		vertical-align: top;
	}

	figure {
		margin: var(--fo-space-5) 0;
	}

	figcaption {
		font-size: var(--fo-font-size-md);
		font-weight: var(--fo-font-weight-semibold);
	}

	.table figcaption {
		margin-bottom: var(--fo-space-2);
	}

	.table :global(.grid) {
		line-height: var(--fo-line-height-body);
	}

	.table :global(tr.heading th) {
		color: var(--fo-color-ink);
	}

	.warn {
		padding: var(--fo-space-2);
	}

	.drawing figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: var(--fo-space-1) var(--fo-space-4);
		margin-top: var(--fo-space-2);
	}

	.open {
		font-size: var(--fo-font-size-md);
		font-weight: var(--fo-font-weight-regular);
		white-space: nowrap;
	}

	.single {
		display: block;
		padding: var(--fo-space-3);
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-paper);
	}

	.single:hover,
	.sheets a:hover .thumb {
		border-color: var(--fo-color-frame);
	}

	/* A figure's sheets in one row that scrolls sideways, so that what follows them stays near. */
	.sheets {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 10.5rem;
		gap: var(--fo-space-3);
		margin: 0;
		padding: 0.125rem 0.125rem var(--fo-space-2);
		list-style: none;
		overflow-x: auto;
	}

	.sheets a {
		display: grid;
		gap: 0.125rem;
		font-size: var(--fo-font-size-sm);
		text-decoration: none;
		text-align: center;
	}

	.thumb,
	.withheld {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		padding: var(--fo-space-2);
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-paper);
		overflow: hidden;
	}

	.withheld {
		background: var(--fo-color-sunken);
		color: var(--fo-color-muted);
	}

	.parts h3 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 var(--fo-space-2);
		margin: var(--fo-space-6) 0 var(--fo-space-2);
		font-size: var(--fo-font-size-md);
	}

	.parts .open {
		margin-left: auto;
	}

	.index {
		columns: 19rem;
		column-gap: var(--fo-space-8);
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--fo-font-size-md);
	}

	.index li {
		display: flex;
		justify-content: space-between;
		gap: var(--fo-space-4);
		padding: 0.1875rem 0;
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		break-inside: avoid;
	}

	.index li:target {
		background: var(--fo-color-highlight);
		color: var(--fo-color-on-highlight);
	}

	.index li:target .muted {
		color: inherit;
	}

	.refs {
		display: flex;
		flex-wrap: wrap;
		justify-content: end;
		gap: 0 var(--fo-space-3);
	}

	.form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: var(--fo-space-2) var(--fo-space-4);
		font-size: var(--fo-font-size-md);
	}

	.form p {
		margin: 0;
	}

	/* Without a margin to put them in, the actions wait until they are asked for. */
	@container main (max-width: 78rem) {
		.tools {
			display: none;
			position: static;
			width: auto;
			justify-content: end;
		}

		.pinned .tools {
			display: flex;
		}
	}
</style>
