<script lang="ts">
	import { fileHref } from '#lib/blocks.ts';
	import { plural, readHref } from '#lib/manual.ts';
	import { withReferences } from '#lib/reader.ts';
	import { showSource, ui } from '#lib/state/ui.svelte.ts';
	import type { ReaderNode, SourceRegion } from '#lib/types.ts';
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

	const pages = (regions: SourceRegion[]) => {
		const first = regions[0].page;
		const last = regions[regions.length - 1].page;
		return last > first ? `pp. ${first}–${last}` : `p. ${first}`;
	};
</script>

{#snippet tools(node: ReaderNode)}
	{#if node.source.length > 0}
		<span class="tools">
			<button
				class="quiet"
				title="View on the source page"
				onclick={() => source(node, label(node))}
			>
				<span class="sr-only">View on source page,</span>
				{pages(node.source)}
			</button>
			<CopyLink href={readHref(manualId, unit, node.id)} label="Link" />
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
							<table class="layout">
								<tbody>
									{#each node.grid as row, r (r)}
										<tr>
											{#each row as cell, c (c)}<td>{cell}</td>{/each}
										</tr>
									{/each}
								</tbody>
							</table>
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
					<div class="scroll-x">
						<table class="grid">
							<tbody>
								{#each node.rows as row (row.id)}
									<tr id={row.id} class={row.kind}>
										{#if row.kind === 'notice'}
											<td colspan={width} class="warn">
												<Notice severity={row.severity ?? 'note'} text={row.cells[0]} />
											</td>
										{:else if row.kind === 'heading'}
											<th colspan={width} scope="colgroup">{row.cells.join(' ')}</th>
										{:else}
											{#each row.cells as cell, c (c)}
												{const span = $derived(
													c === row.cells.length - 1 ? width - row.cells.length + 1 : 1
												)}
												{#if row.kind === 'header'}
													<th scope="col" colspan={span}>{cell}</th>
												{:else}
													<td
														colspan={span}
														style:padding-left={c === 0 && row.depth
															? `${0.625 + row.depth}rem`
															: undefined}>{cell}</td
													>
												{/if}
											{/each}
										{/if}
									</tr>
								{/each}
							</tbody>
						</table>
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
				<div class="card form">
					<p>
						<strong>Form.</strong> A form printed in the manual for filling in by hand. It is kept as a
						page.
					</p>
					<button class="field" onclick={() => source(node, 'This form')}>
						View page {node.source[0]?.page}
					</button>
				</div>
			{/if}
			{@render tools(node)}
		</div>
	{/each}
</div>

<style>
	.nodes {
		--tools: 7.5rem;
		font-size: 1.0625rem;
		line-height: 1.6;
	}

	.node {
		position: relative;
		margin: 0 0 0.75rem;
		border-radius: 4px;
	}

	.node:target {
		background: var(--mark);
		box-shadow: 0 0 0 0.375rem var(--mark);
	}

	/* The small actions sit in the margin and show for the piece under the pointer. */
	.tools {
		position: absolute;
		top: 0.125rem;
		left: calc(100% + 0.75rem);
		display: flex;
		width: var(--tools);
		opacity: 0;
	}

	.node:hover > .tools,
	.node:focus-within > .tools,
	.pinned .tools {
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
		margin-bottom: 1.25rem;
		font-size: clamp(1.25rem, 1rem + 1.6vw, 1.625rem);
	}

	.heading h2 {
		margin: 2.25rem 0 0.75rem;
		font-size: 1.25rem;
	}

	.heading h3 {
		margin: 1.5rem 0 0.5rem;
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
		gap: 0.625rem;
		padding-left: calc(var(--depth) * 1.5rem);
	}

	.marker {
		flex: none;
		min-width: 1.5rem;
		color: var(--muted);
		font-variant-numeric: tabular-nums;
	}

	.para p {
		margin: 0;
		min-width: 0;
		white-space: pre-line;
		overflow-wrap: anywhere;
	}

	.emphasis {
		font-weight: 600;
	}

	.missing {
		text-decoration: underline dotted var(--muted);
	}

	/* Text that the manual sets in columns without calling it a table, such as an equation's terms. */
	.layout {
		border-collapse: collapse;
		font-size: 0.9375rem;
	}

	.layout td {
		padding: 0.125rem 1rem 0.125rem 0;
		vertical-align: top;
	}

	figure {
		margin: 1.25rem 0;
	}

	figcaption {
		font-size: 0.9375rem;
		font-weight: 600;
	}

	.table figcaption {
		margin-bottom: 0.375rem;
	}

	.table .grid {
		font-size: 0.9375rem;
		border: 1px solid var(--line);
		background: var(--surface);
	}

	.table tr.heading th {
		background: var(--sunken);
		color: var(--ink);
	}

	.table tr:target {
		background: var(--mark);
	}

	.warn {
		padding: 0.5rem;
	}

	.drawing figcaption {
		display: flex;
		flex-wrap: wrap;
		justify-content: space-between;
		gap: 0.25rem 1rem;
		margin-top: 0.5rem;
	}

	.open {
		font-size: 0.875rem;
		font-weight: 400;
		white-space: nowrap;
	}

	.single {
		display: block;
		padding: 0.75rem;
		border: 1px solid var(--line);
		border-radius: var(--radius);
		background: #fff;
	}

	.single:hover,
	.sheets a:hover .thumb {
		border-color: var(--accent);
	}

	/* A figure's sheets in one row that scrolls sideways, so that what follows them stays near. */
	.sheets {
		display: grid;
		grid-auto-flow: column;
		grid-auto-columns: 10.5rem;
		gap: 0.75rem;
		margin: 0;
		padding: 0.125rem 0.125rem 0.5rem;
		list-style: none;
		overflow-x: auto;
	}

	.sheets a {
		display: grid;
		gap: 0.125rem;
		font-size: 0.8125rem;
		text-decoration: none;
		text-align: center;
	}

	.thumb,
	.withheld {
		display: grid;
		place-items: center;
		aspect-ratio: 1;
		padding: 0.375rem;
		border: 1px solid var(--line);
		border-radius: 6px;
		background: #fff;
		overflow: hidden;
	}

	.withheld {
		background: var(--sunken);
		color: var(--muted);
	}

	.parts h3 {
		display: flex;
		flex-wrap: wrap;
		align-items: baseline;
		gap: 0 0.5rem;
		margin: 1.5rem 0 0.5rem;
		font-size: 0.9375rem;
	}

	.parts .open {
		margin-left: auto;
	}

	.index {
		columns: 19rem;
		column-gap: 2rem;
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: 0.875rem;
	}

	.index li {
		display: flex;
		justify-content: space-between;
		gap: 1rem;
		padding: 0.1875rem 0;
		border-bottom: 1px solid var(--line);
		break-inside: avoid;
	}

	.index li:target {
		background: var(--mark);
	}

	.refs {
		display: flex;
		flex-wrap: wrap;
		justify-content: end;
		gap: 0 0.75rem;
	}

	.form {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		font-size: 0.9375rem;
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
