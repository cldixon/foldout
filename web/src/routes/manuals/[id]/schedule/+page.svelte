<script lang="ts">
	import { goto } from '$app/navigation';
	import Notice from '#lib/components/Notice.svelte';
	import { manualName, plural, scheduleHref, sourcePageHref } from '#lib/manual.ts';
	import type { Task, TaskTable } from '#lib/server/schedule.ts';
	import { loadTicks, setTicks, ticks, ticksChanged } from '#lib/state/ticks.svelte.ts';
	import { showSource } from '#lib/state/ui.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const document = $derived(data.manual.document);
	const tasks = $derived(data.tasks);
	const filter = $derived(tasks.filter);
	const filtered = $derived(Object.values(filter).some(Boolean));

	/** What the list is of, in words, for its heading and the printed page. */
	const about = $derived(
		[
			data.schedule.find((interval) => interval.key === filter.every)?.label ?? '',
			tasks.chosen.equipment,
			tasks.chosen.part,
			filter.q && `“${filter.q}”`
		]
			.filter(Boolean)
			.join(' · ')
	);

	const ids = $derived(
		tasks.whole
			? tasks.groups.flatMap((group) =>
					group.tables.flatMap((table) =>
						table.runs.flatMap((run) => run.tasks.map((task) => task.id))
					)
				)
			: []
	);
	const shown = (tables: TaskTable[]) =>
		tables.reduce((n, { runs }) => n + runs.reduce((m, run) => m + run.tasks.length, 0), 0);
	const done = $derived(ids.filter((task) => ticks.done[task]).length);

	$effect(() => loadTicks(id, document.revision));

	let form = $state<HTMLFormElement>();
	let waiting: ReturnType<typeof setTimeout> | undefined;
	$effect(() => () => clearTimeout(waiting));

	/** Puts the filters in the address, which brings the narrowed list from the server. */
	function apply(replace = false) {
		clearTimeout(waiting);
		if (!form) return;
		const chosen = Object.fromEntries(
			Array.from(new FormData(form), ([name, value]) => [name, String(value).trim()])
		);
		// A heading belongs to one table, so it goes when the table does.
		if (chosen.equipment !== filter.equipment) delete chosen.part;
		goto(scheduleHref(id, chosen), { reset: false, replace });
	}

	function typed() {
		clearTimeout(waiting);
		waiting = setTimeout(() => apply(true), 250);
	}

	/** Shows the address's words in the text filter, but never over what is being typed. */
	function words(input: HTMLInputElement) {
		const { q } = filter;
		if (window.document.activeElement !== input) input.value = q;
	}

	function source(event: MouseEvent, task: Task) {
		if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
		event.preventDefault();
		showSource({
			manualId: id,
			page: task.source[0].page,
			regions: task.source,
			label: 'This task',
			link: task.href ?? undefined
		});
	}
</script>

<svelte:head><title>Schedule · {manualName(data.manual)}</title></svelte:head>
<svelte:window onstorage={ticksChanged} />

{#snippet row(task: Task)}
	<li class={['task', { done: tasks.whole && ticks.done[task.id] }]}>
		{#if tasks.whole}
			<input
				type="checkbox"
				id="tick-{task.id}"
				checked={ticks.done[task.id] ?? false}
				onchange={(event) => setTicks([task.id], event.currentTarget.checked)}
			/>
		{/if}
		<div class="what">
			{#if tasks.whole}
				<label for="tick-{task.id}">{task.text}</label>
			{:else}
				{task.text}
			{/if}
			{#if task.often}<p class="muted">{task.often}.</p>{/if}
			{#each task.notes as note (note)}<p class="muted">{note}</p>{/each}
		</div>
		<div class="about">
			<span class="mono printed" title="As the manual prints it">{task.printed}</span>
			{#if task.source.length > 0}
				<a
					class="quiet"
					href={sourcePageHref(id, task.source[0].page, task.id)}
					title="View on source page {task.source[0].page}"
					onclick={(event) => source(event, task)}
				>
					<span class="sr-only">View on source page,</span>
					p. {task.source[0].page}
				</a>
			{/if}
			{#if task.href}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<a class="quiet no-print" href={task.href}>Read in place</a>
			{/if}
		</div>
	</li>
{/snippet}

{#snippet list(tables: TaskTable[])}
	{#each tables as table (table.key)}
		<section class="table">
			<h3>
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				{#if table.href}<a href={table.href}>{table.label}</a>{:else}{table.label}{/if}
			</h3>
			{#each table.runs as run (run.tasks[0].id)}
				{#each run.notices as notice (notice.id)}
					<div class="notice"><Notice severity={notice.severity} text={notice.text} /></div>
				{/each}
				{#if run.path.length > 0}<h4>{run.path.join(' › ')}</h4>{/if}
				<ul>
					{#each run.tasks as task (task.id)}{@render row(task)}{/each}
				</ul>
			{/each}
		</section>
	{/each}
{/snippet}

<div class="page">
	<h1>Schedule</h1>

	{#if tasks.total === 0}
		<p class="planned">This manual has no tasks that say how often to do them.</p>
	{:else}
		<p class="muted no-print">
			The maintenance tasks in this manual’s tables, by how often they are done.
			{#if !tasks.whole}Choose an interval or equipment to tick tasks off or print them.{/if}
		</p>

		<form
			class="filters no-print"
			method="get"
			bind:this={form}
			onsubmit={(event) => {
				event.preventDefault();
				apply();
			}}
		>
			<label>
				<span class="eyebrow">How often</span>
				<select class="field" name="every" value={filter.every} onchange={() => apply()}>
					<option value="">Any interval</option>
					{#each tasks.intervals as { key, label, count } (key)}
						<option value={key}>{label} ({count})</option>
					{/each}
				</select>
			</label>
			<label>
				<span class="eyebrow">Equipment</span>
				<select class="field" name="equipment" value={filter.equipment} onchange={() => apply()}>
					<option value="">All equipment</option>
					{#each tasks.equipment as { unit, tables } (unit)}
						<optgroup label={unit}>
							{#each tables as { key, label, count } (key)}
								<option value={key}>{label} ({count})</option>
							{/each}
						</optgroup>
					{/each}
				</select>
			</label>
			{#if tasks.parts.length > 0}
				<label>
					<span class="eyebrow">Part of it</span>
					<select class="field" name="part" value={filter.part} onchange={() => apply()}>
						<option value="">All of it</option>
						{#each tasks.parts as { key, label, count } (key)}
							<option value={key}>{label} ({count})</option>
						{/each}
					</select>
				</label>
			{/if}
			<label>
				<span class="eyebrow">Words</span>
				<input
					class="field"
					type="search"
					name="q"
					placeholder="Such as filter or lubricate"
					value={filter.q}
					oninput={typed}
					{@attach words}
				/>
			</label>
			<noscript><button class="field">Show</button></noscript>
		</form>

		<div class="toolbar status">
			<p>
				<strong aria-live="polite">
					{tasks.count === tasks.total
						? plural(tasks.count, 'task')
						: `${tasks.count.toLocaleString('en')} of ${plural(tasks.total, 'task')}`}
				</strong>
				{#if about}<span class="muted">{about}</span>{/if}
				{#if filtered}<a class="quiet no-print" href={scheduleHref(id)}>Clear the filters</a>{/if}
			</p>
			{#if ids.length > 0 && ticks.ready}
				<div class="no-print">
					<span class="small" aria-live="polite">{done} of {ids.length} done</span>
					<button class="field" disabled={done === 0} onclick={() => setTicks(ids, false)}>
						Clear ticks
					</button>
					<button class="field" onclick={() => window.print()}>Print checklist</button>
				</div>
			{/if}
		</div>

		<p class="print-only small">
			Revision {document.revision_label ?? document.revision}. Date ______________ Done by
			____________________
		</p>

		{#each tasks.groups as { interval, count, tables } (interval.key)}
			{#if tasks.whole}
				<section>
					<h2>{interval.label} <span class="count">{count}</span></h2>
					{@render list(tables)}
				</section>
			{:else}
				<div class="line">
					<details>
						<summary>
							<h2>{interval.label}</h2>
							<span class="count">{count}</span>
						</summary>
						{@render list(tables)}
						{#if count > shown(tables)}
							<p class="muted small rest">
								These are the first {shown(tables)} of {count}.
							</p>
						{/if}
					</details>
					<a class="all small" href={scheduleHref(id, { ...filter, every: interval.key })}>
						Show all<span class="sr-only">: {interval.label}</span>
					</a>
				</div>
			{/if}
		{:else}
			<p class="planned">
				No task matches these filters. <a href={scheduleHref(id)}>Show every task</a>
			</p>
		{/each}
		{#if tasks.whole && tasks.count > 0}
			<p class="muted small kept no-print">
				Ticks are kept in this browser, for this revision of the manual. The link to this page shares
				the list, not the ticks.
			</p>
		{/if}
	{/if}
</div>

<style>
	.filters {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		gap: var(--fo-space-3) var(--fo-space-4);
		align-items: end;
		margin: var(--fo-space-5) 0;
	}

	.filters label {
		display: block;
		min-width: 0;
	}

	.filters .eyebrow {
		display: block;
	}

	.filters .field {
		width: 100%;
	}

	.status {
		padding: var(--fo-space-2) 0;
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.count {
		color: var(--fo-color-muted);
		font: var(--fo-font-size-md) var(--fo-font-mono);
	}

	h3 {
		margin: var(--fo-space-5) 0 var(--fo-space-2);
	}

	h4 {
		margin: var(--fo-space-4) 0 var(--fo-space-1);
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
		font-weight: var(--fo-font-weight-medium);
		line-height: var(--fo-line-height-snug);
	}

	.notice {
		margin: var(--fo-space-2) 0;
		font-size: var(--fo-font-size-md);
	}

	ul {
		margin: 0;
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-surface);
		list-style: none;
	}

	.task {
		display: flex;
		gap: var(--fo-space-3);
		align-items: baseline;
		padding: var(--fo-space-2) var(--fo-space-3);
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
	}

	.task + :global(.task) {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	.task input {
		flex: none;
		width: 1.125rem;
		height: 1.125rem;
		margin: 0;
		translate: 0 0.2rem;
	}

	.what {
		flex: 1;
		min-width: 0;
		overflow-wrap: anywhere;
	}

	.what label {
		display: block;
		cursor: pointer;
	}

	.what p {
		margin: var(--fo-space-1) 0 0;
		font-size: var(--fo-font-size-sm);
	}

	.done label {
		color: var(--fo-color-muted);
	}

	.about {
		display: flex;
		flex: none;
		gap: var(--fo-space-2);
		align-items: baseline;
	}

	.printed {
		color: var(--fo-color-muted);
		white-space: nowrap;
	}

	/* Until a filter narrows the list, each interval is a line that opens onto its first tasks. */
	.line {
		position: relative;
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	summary {
		padding: var(--fo-space-3) 6rem var(--fo-space-3) 0;
		cursor: pointer;
	}

	summary h2 {
		display: inline;
		margin-right: var(--fo-space-2);
		font-size: var(--fo-font-size-body);
	}

	.all {
		position: absolute;
		top: var(--fo-space-3);
		right: 0;
	}

	.rest,
	.kept {
		margin: var(--fo-space-3) 0 0;
	}

	details[open] {
		padding-bottom: var(--fo-space-5);
	}

	@media (max-width: 40rem) {
		.task {
			flex-wrap: wrap;
		}

		.what {
			flex-basis: calc(100% - 3rem);
		}

		.about {
			flex-basis: 100%;
		}

		input ~ .about {
			padding-left: calc(1.125rem + var(--fo-space-3));
		}
	}

	@media print {
		h2,
		h3,
		h4,
		.notice {
			break-after: avoid;
		}

		.task,
		.notice {
			break-inside: avoid;
		}

		.about .quiet {
			color: inherit;
		}
	}
</style>
