<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import Notice from '#lib/components/Notice.svelte';
	import OpenRounds from '#lib/components/OpenRounds.svelte';
	import { manualName, plural, scheduleHref, sourcePageHref } from '#lib/manual.ts';
	import type { Task, TaskTable } from '#lib/server/schedule.ts';
	import { encodeRound, MAX_CHECK_NOTE, MAX_NAME, progressOf, progressText } from '#lib/rounds.ts';
	import {
		loadMarks,
		marks,
		rounds,
		roundsChanged,
		saveRound,
		setMark,
		startAgain
	} from '#lib/state/rounds.svelte.ts';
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

	const all = $derived(
		tasks.whole
			? tasks.groups.flatMap((group) =>
					group.tables.flatMap((table) => table.runs.flatMap((run) => run.tasks))
				)
			: []
	);
	const shown = (tables: TaskTable[]) =>
		tables.reduce((n, { runs }) => n + runs.reduce((m, run) => m + run.tasks.length, 0), 0);

	$effect(() => loadMarks(id, document.revision));

	/** This list as a round. It is kept once something in it is marked. */
	const href = $derived(scheduleHref(id, filter));
	const kept = $derived(
		rounds.list.find((r) => r.href === href && r.revision === document.revision)
	);
	const round = $derived({
		href,
		manualId: id,
		revision: document.revision,
		manual: manualName(data.manual),
		about,
		tasks: all.map((task) => task.id),
		machine: kept?.machine ?? '',
		by: kept?.by ?? ''
	});
	const progress = $derived(progressOf(round.tasks, marks.of));
	const sent = $derived(
		`${resolve('/rounds/shared')}#${encodeRound({
			...round,
			revision: document.revision_label ?? document.revision,
			at: kept?.at ?? 0,
			checks: all.map(({ id, text }) => ({
				id,
				text,
				...(marks.of[id] ?? { state: '' as const, note: '' })
			}))
		})}`
	);

	/** Longer than some mail and chat apps pass on whole. */
	const LONG_LINK = 8000;

	/** The checks whose empty note was opened to write in. */
	let noting = $state<Record<string, boolean>>({});

	function problem(task: Task) {
		const found = marks.of[task.id]?.state !== 'problem';
		noting[task.id] = found;
		setMark(round, task.id, { state: found ? 'problem' : '' });
	}

	const focus = (field: HTMLElement) => {
		// Only one that was just opened, not those that were there when the page was.
		if (noting[field.id.slice('note-'.length)]) field.focus();
	};

	function clear() {
		const lost = 'Take every mark and note off this list? Send it first if someone needs it.';
		if (!confirm(lost)) return;
		noting = {};
		startAgain(round);
	}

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
<svelte:window onstorage={roundsChanged} />

{#snippet row(task: Task)}
	{const mark = $derived(tasks.whole ? marks.of[task.id] : undefined)}
	<li class={['task', mark?.state]}>
		{#if tasks.whole}
			<Checkbox
				id="tick-{task.id}"
				checked={mark?.state === 'ok'}
				onCheckedChange={(checked) => setMark(round, task.id, { state: checked ? 'ok' : '' })}
			/>
		{/if}
		<div class="what">
			{#if tasks.whole}
				<Label for="tick-{task.id}" id="text-{task.id}">{task.text}</Label>
			{:else}
				{task.text}
			{/if}
			{#if task.often}<p class="muted">{task.often}.</p>{/if}
			{#each task.notes as note (note)}<p class="muted">{note}</p>{/each}
			{#if mark?.state === 'problem'}<p class="print-only"><strong>Problem</strong></p>{/if}
			{#if mark?.note}<p class="print-only">{mark.note}</p>{/if}
			{#if tasks.whole && marks.ready}
				<div class="mark no-print">
					<Button variant="outline" size="sm"
						type="button"
					 class="chip"
						aria-pressed={mark?.state === 'problem'}
						aria-describedby="text-{task.id}"
						onclick={() => problem(task)}>Problem</Button>
					{#if mark?.note || noting[task.id]}
						<Textarea
							id="note-{task.id}"
							rows={2}
							maxlength={MAX_CHECK_NOTE}
							aria-label="Note on: {task.text}"
							placeholder={mark?.state === 'problem' ? 'What is wrong?' : 'Note'}
							value={mark?.note ?? ''}
							oninput={(event) => setMark(round, task.id, { note: event.currentTarget.value })}
							{@attach focus}
						></Textarea>
					{:else if mark}
						<Button variant="link" size="sm" type="button" class="quiet" onclick={() => (noting[task.id] = true)}>
							Add a note<span class="sr-only"> on: {task.text}</span>
						</Button>
					{/if}
				</div>
			{/if}
		</div>
		<div class="about">
			<span class="mono printed" title="As the manual prints it">{task.printed}</span>
			{#if task.source.length > 0}
				<Button variant="link" size="sm"
				 class="quiet"
					href={sourcePageHref(id, task.source[0].page, task.id)}
					title="View on source page {task.source[0].page}"
					onclick={(event) => source(event, task)}
				>
					<span class="sr-only">View on source page,</span>
					p. {task.source[0].page}
				</Button>
			{/if}
			{#if task.href}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Button variant="link" size="sm" class="quiet no-print" href={task.href}>Read in place</Button>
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
			{#if !tasks.whole}Choose an interval or equipment to check tasks off, send them or print them.{/if}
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
			<Label>
				<span class="eyebrow">How often</span>
				<NativeSelect name="every" value={filter.every} onchange={() => apply()}>
					<NativeSelectOption value="">Any interval</NativeSelectOption>
					{#each tasks.intervals as { key, label, count } (key)}
						<NativeSelectOption value={key}>{label} ({count})</NativeSelectOption>
					{/each}
				</NativeSelect>
			</Label>
			<Label>
				<span class="eyebrow">Equipment</span>
				<NativeSelect name="equipment" value={filter.equipment} onchange={() => apply()}>
					<NativeSelectOption value="">All equipment</NativeSelectOption>
					{#each tasks.equipment as { unit, tables } (unit)}
						<optgroup label={unit}>
							{#each tables as { key, label, count } (key)}
								<NativeSelectOption value={key}>{label} ({count})</NativeSelectOption>
							{/each}
						</optgroup>
					{/each}
				</NativeSelect>
			</Label>
			{#if tasks.parts.length > 0}
				<Label>
					<span class="eyebrow">Part of it</span>
					<NativeSelect name="part" value={filter.part} onchange={() => apply()}>
						<NativeSelectOption value="">All of it</NativeSelectOption>
						{#each tasks.parts as { key, label, count } (key)}
							<NativeSelectOption value={key}>{label} ({count})</NativeSelectOption>
						{/each}
					</NativeSelect>
				</Label>
			{/if}
			<Label>
				<span class="eyebrow">Words</span>
				<Input
				
					type="search"
					name="q"
					placeholder="Such as filter or lubricate"
					value={filter.q}
					oninput={typed}
					{@attach words}
				/>
			</Label>
			<noscript><Button variant="outline" size="lg" type="submit">Show</Button></noscript>
		</form>

		<OpenRounds manualId={id} except={href} />

		<div class="toolbar status">
			<p>
				<strong aria-live="polite">
					{tasks.count === tasks.total
						? plural(tasks.count, 'task')
						: `${tasks.count.toLocaleString('en')} of ${plural(tasks.total, 'task')}`}
				</strong>
				{#if about}<span class="muted">{about}</span>{/if}
				{#if filtered}<Button variant="link" size="sm" class="quiet no-print" href={scheduleHref(id)}>Clear the filters</Button>{/if}
			</p>
			{#if all.length > 0 && marks.ready}
				<div class="no-print">
					<span class="small" aria-live="polite">{progressText(progress)}</span>
					<Button variant="outline" size="lg" type="submit" onclick={() => window.print()}>Print checklist</Button>
				</div>
			{/if}
		</div>

		<p class="print-only small">
			Revision {document.revision_label ?? document.revision}. {round.machine
				? `Machine: ${round.machine}.`
				: ''} Date ______________ Done by {round.by || '____________________'}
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
		{#if all.length > 0 && marks.ready}
			<section class="send no-print" aria-labelledby="send">
				<h2 id="send">Send this round</h2>
				<p aria-live="polite">{progressText(progress)}.</p>
				<div class="names">
					<Label>
						<span class="eyebrow">Machine</span>
						<Input
						
							maxlength={MAX_NAME}
							placeholder="Such as Generator 1"
							value={round.machine}
							oninput={(event) => saveRound({ ...round, machine: event.currentTarget.value })}
						/>
					</Label>
					<Label>
						<span class="eyebrow">Done by</span>
						<Input
						
							maxlength={MAX_NAME}
							autocomplete="name"
							value={round.by}
							oninput={(event) => saveRound({ ...round, by: event.currentTarget.value })}
						/>
					</Label>
				</div>
				<p class="actions">
					{#if progress.checked > 0}
						<CopyLink href={sent} label="Copy link with results" class="field primary" />
						<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
						<a href={sent}>See what they will see</a>
					{/if}
					{#if kept || progress.checked > 0}<Button variant="link" size="sm" type="submit" class="quiet" onclick={clear}>Start again</Button>{/if}
				</p>
				{#if progress.checked > 0 && sent.length > LONG_LINK}
					<p class="small">
						This list has {plural(progress.total, 'check')}, so its link is very long, and some apps cut
						long links short. Choose one kind of equipment above for a shorter one.
					</p>
				{/if}
				{#if rounds.unsaved}
					<p class="muted small">
						<strong>The last change was not saved.</strong> Copy the link before you close the page.
					</p>
				{/if}
			</section>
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

	.filters :global(label) {
		display: block;
		min-width: 0;
	}

	.filters .eyebrow {
		display: block;
	}

	.filters :global(:is(input, textarea, [data-slot='native-select-wrapper'])) {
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

	.task :global([data-slot='checkbox']) {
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

	.what :global(label) {
		display: block;
		cursor: pointer;
	}

	.what p {
		margin: var(--fo-space-1) 0 0;
		font-size: var(--fo-font-size-sm);
	}

	.ok :global(label) {
		color: var(--fo-color-muted);
	}

	.problem {
		box-shadow: inset var(--fo-border-width-marker) 0 var(--fo-color-danger);
	}

	.mark {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-2) var(--fo-space-3);
		align-items: center;
		margin-top: var(--fo-space-2);
	}

	.mark :global(.chip) {
		min-height: 2rem;
	}

	.mark :global(textarea) {
		flex: 1 1 14rem;
		min-width: 0;
		resize: vertical;
	}

	.send {
		margin-top: var(--fo-space-7);
		padding-top: var(--fo-space-2);
		border-top: var(--fo-border-width-strong) solid var(--fo-color-edge);
	}

	.names {
		display: grid;
		grid-template-columns: repeat(auto-fit, minmax(min(100%, 13rem), 1fr));
		gap: var(--fo-space-3) var(--fo-space-4);
		max-width: 40rem;
	}

	.names .eyebrow {
		display: block;
	}

	.names :global(:is(input, textarea, [data-slot='native-select-wrapper'])) {
		width: 100%;
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-3) var(--fo-space-4);
		align-items: center;
		margin: var(--fo-space-4) 0;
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

	.rest {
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

		:global([data-slot='checkbox']) ~ .about {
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

		.about :global(.quiet) {
			color: inherit;
		}
	}
</style>
