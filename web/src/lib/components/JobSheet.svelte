<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import { Textarea } from '#lib/components/ui/textarea/index.ts';
	import * as Table from '#lib/components/ui/table/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { Input } from '#lib/components/ui/input/index.ts';
	import { NativeSelect, NativeSelectOption } from '#lib/components/ui/native-select/index.ts';
	import type { Snippet } from 'svelte';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { blockHref } from '#lib/blocks.ts';
	import {
		csvName,
		encodeJob,
		jobBrief,
		jobCsv,
		MAX_NOTE,
		MAX_QUANTITY,
		MAX_TITLE,
		misfit,
		partFlags,
		placeLabel,
		readQuantity,
		type Job,
		type JobNotices
	} from '#lib/jobs.ts';
	import { manualHref, manualName, partHref, plural } from '#lib/manual.ts';
	import { removeFromJob, setQuantity, updateJob } from '#lib/state/jobs.svelte.ts';
	import type { ManualSummary } from '#lib/types.ts';
	import CopyLink from './CopyLink.svelte';
	import Notice from './Notice.svelte';

	/** A job in full. With its `id` it can be changed; a job from a link has none, and cannot. */
	let {
		job,
		id,
		manuals,
		eyebrow,
		actions
	}: {
		job: Omit<Job, 'id' | 'at'>;
		id?: string;
		manuals: ManualSummary[];
		eyebrow: Snippet;
		actions: Snippet;
	} = $props();

	const stocked = $derived(job.parts.filter((part) => part.nsns.length > 0).length);
	const misfits = $derived(job.parts.filter((part) => misfit(part, job.model, manuals)).length);
	const counts = $derived(
		[
			plural(job.parts.length, 'part'),
			job.parts.length > 0 && `${stocked} with a stock number`,
			job.parts.length > stocked && `${job.parts.length - stocked} without`,
			misfits > 0 && `${misfits} not for ${job.model}`,
			job.refs.length > 0 && `${job.refs.length} pinned`
		].filter(Boolean)
	);

	/** The models that the library's manuals cover, and the job's own when none of them does. */
	const models = $derived([
		...new Set([
			...manuals.flatMap((m) => (m.document.equipment ?? []).map((e) => e.model)),
			...(job.model ? [job.model] : [])
		])
	]);
	const nameOf = (manualId: string) => {
		const manual = manuals.find((m) => m.id === manualId);
		return manual ? manualName(manual) : manualId;
	};

	// The warnings are asked for again whenever what is pinned changes.
	const pinned = $derived(job.refs.map((ref) => ref.id).join(','));
	let warnings = $state.raw<JobNotices | 'loading' | 'failed'>('loading');
	let attempt = $state(0);

	$effect(() => {
		void attempt;
		const ids = pinned.split(',').filter(Boolean);
		const stop = new AbortController();
		warnings = ids.length > 0 ? 'loading' : { notices: [], missing: [] };
		if (ids.length > 0) {
			fetchWarnings(ids, stop.signal).then(
				(found) => (warnings = found),
				() => {
					if (!stop.signal.aborted) warnings = 'failed';
				}
			);
		}
		return () => stop.abort();
	});

	/** Asks for 50 at a time, which is as many as the server takes. */
	async function fetchWarnings(ids: string[], signal: AbortSignal): Promise<JobNotices> {
		const all: JobNotices = { notices: [], missing: [] };
		for (let i = 0; i < ids.length; i += 50) {
			const some = ids.slice(i, i + 50);
			const response = await fetch(`${resolve('/notices.json')}?ids=${some.join(',')}`, { signal });
			if (!response.ok) throw new Error(`The server answered ${response.status}`);
			const found: JobNotices = await response.json();
			all.missing.push(...found.missing);
			for (const notice of found.notices) {
				const same = all.notices.find((n) => n.id === notice.id);
				if (same) same.refs.push(...notice.refs);
				else all.notices.push(notice);
			}
		}
		signal.throwIfAborted();
		return all;
	}

	const known = $derived(typeof warnings === 'string' ? null : warnings);
	const touches = $derived.by(() => {
		const all = known?.notices ?? [];
		const cautions = all.filter((n) => n.severity === 'caution').length;
		return [
			all.length > cautions && plural(all.length - cautions, 'warning'),
			cautions > 0 && plural(cautions, 'caution')
		]
			.filter(Boolean)
			.join(' and ');
	});
	const titleOf = (refId: string) => job.refs.find((ref) => ref.id === refId)?.title ?? '';

	const address = (blockId: string) => new URL(blockHref(blockId), page.url.origin).href;

	function download() {
		// The mark at the start tells Excel that the file is UTF-8.
		const file = new Blob(['\ufeff', jobCsv(job, manuals, address)], { type: 'text/csv' });
		const link = document.createElement('a');
		link.href = URL.createObjectURL(file);
		link.download = csvName(job.title);
		link.click();
		setTimeout(() => URL.revokeObjectURL(link.href), 10_000);
	}

	let brief = $state<'idle' | 'copied' | 'failed'>('idle');
	async function copyBrief() {
		try {
			await navigator.clipboard.writeText(jobBrief(job, manuals, address, known));
			brief = 'copied';
		} catch {
			brief = 'failed';
		}
		setTimeout(() => (brief = 'idle'), 2000);
	}

	function changeQuantity(input: HTMLInputElement, partId: string, now: number) {
		const quantity = readQuantity(input.value);
		if (id && quantity !== null) setQuantity(id, partId, quantity);
		// What is not a quantity gives way to the one there was.
		else input.value = String(now);
	}
</script>

<div class="job-sheet">
	<header>
		<p class="eyebrow">{@render eyebrow()}</p>
		<h1>{job.title}</h1>
		<p class="counts">
			{counts.join(' · ')}
			{#if touches}· <a href="#warnings">touches {touches}</a>{/if}
		</p>
	</header>

	<div class="actions">
		<Button variant="outline" size="lg" onclick={download} disabled={job.parts.length === 0}>
			Download order sheet (CSV)
		</Button>
		<Button variant="outline" size="lg" onclick={() => print()}>Print</Button>
		<Button variant="outline" size="lg" onclick={copyBrief} disabled={warnings === 'loading'}>
			<span aria-live="polite">
				{brief === 'copied'
					? 'Brief copied'
					: brief === 'failed'
						? 'Could not copy'
						: 'Copy brief for an agent'}
			</span>
		</Button>
		{#if id}
			<CopyLink
				class="field"
				href="{resolve('/jobs/shared')}#{encodeJob(job)}"
				label="Copy share link"
			/>
		{/if}
		{@render actions()}
	</div>
	{#if id}
		<p class="muted small hint">
			Changes made after copying are not in the link.
		</p>
	{/if}

	{#if id}
		<div class="edit">
			<Label>
				<span class="eyebrow">Name</span>
				<Input
				
					maxlength={MAX_TITLE}
					value={job.title}
					onchange={(event) => {
						const title = event.currentTarget.value.trim();
						if (title) updateJob(id, { title });
						else event.currentTarget.value = job.title;
					}}
				/>
			</Label>
			<Label>
				<span class="eyebrow">For model</span>
				<NativeSelect
				
					value={job.model}
					onchange={(event) => updateJob(id, { model: event.currentTarget.value })}
				>
					<NativeSelectOption value="">Not said</NativeSelectOption>
					{#each models as model (model)}<NativeSelectOption>{model}</NativeSelectOption>{/each}
				</NativeSelect>
			</Label>
			<Label class="note">
				<span class="eyebrow">Note</span>
				<Textarea
					rows={2}
					maxlength={MAX_NOTE}
					value={job.note}
					onchange={(event) => updateJob(id, { note: event.currentTarget.value })}
				></Textarea>
			</Label>
		</div>
	{/if}
	<!-- The same as plain text, for a job that cannot be changed and for paper. -->
	{#if job.model || job.note}
		<dl class={['facts', 'summary', { 'paper-only': id }]}>
			{#if job.model}
				<dt>For model</dt>
				<dd>{job.model}</dd>
			{/if}
			{#if job.note}
				<dt>Note</dt>
				<dd class="lines">{job.note}</dd>
			{/if}
		</dl>
	{/if}

	<section aria-labelledby="parts">
		<h2 id="parts">Parts</h2>
		{#if job.parts.length === 0}
			<p class="planned">
				No parts yet. Use “Add to job” on any part.
			</p>
		{:else}
			<div class="sheet-table">
				<Table.Root class="grid job-parts">
					<Table.Header>
						<Table.Row>
							<Table.Head>Part number</Table.Head>
							<Table.Head>Description</Table.Head>
							<Table.Head>Stock number</Table.Head>
							<Table.Head class="qty">Quantity</Table.Head>
							<Table.Head>From</Table.Head>
							{#if id}<Table.Head class="end"><span class="sr-only">Remove</span></Table.Head>{/if}
						</Table.Row>
					</Table.Header>
					<Table.Body>
						{#each job.parts as part (part.id)}
							<Table.Row>
								<Table.Cell class="number">
									<a class="mono" href={partHref(part.partNumber)}>{part.partNumber}</a>
									{#if part.cagec}<div class="muted sub">CAGE {part.cagec}</div>{/if}
								</Table.Cell>
								<Table.Cell class="description">
									{part.description}
									{#each partFlags(part, job.model, manuals) as flag (flag)}
										<div class="flag">{flag}</div>
									{/each}
								</Table.Cell>
								<Table.Cell class="stock mono">
									{#each part.nsns as nsn (nsn)}
										<div>{nsn}</div>
									{:else}
										<span class="muted">None</span>
									{/each}
								</Table.Cell>
								<Table.Cell class="qty">
									{#if id}
										<Input
										 class="mono"
											type="number"
											inputmode="numeric"
											min="1"
											max={MAX_QUANTITY}
											step="1"
											aria-label="Quantity of {part.partNumber}"
											value={part.quantity}
											onchange={(event) =>
												changeQuantity(event.currentTarget, part.id, part.quantity)}
										/>
									{:else}
										<span class="mono"><span class="times">× </span>{part.quantity}</span>
									{/if}
								</Table.Cell>
								<Table.Cell class="from">
									<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
									<a href={part.href || blockHref(part.id)}>{placeLabel(part)}</a>
									<div class="muted sub">{nameOf(part.manualId)}</div>
								</Table.Cell>
								{#if id}
									<Table.Cell class="end">
										<Button variant="link" size="sm"
										 class="quiet"
											aria-label="Remove {part.partNumber}"
											onclick={() => removeFromJob(id, part.id)}>Remove</Button>
									</Table.Cell>
								{/if}
							</Table.Row>
						{/each}
					</Table.Body>
				</Table.Root>
			</div>
		{/if}
	</section>

	{#if job.refs.length > 0}
		<section id="warnings" aria-live="polite">
			{#if warnings === 'loading'}
				<p class="muted small">Looking for the warnings that apply…</p>
			{:else if warnings === 'failed'}
				<div class="unknown">
					<strong>The warnings for this job could not be loaded.</strong> Read the pinned references for
					theirs before any work.
					<Button variant="outline" size="lg" onclick={() => attempt++}>Try again</Button>
				</div>
			{:else}
				{#if touches}
					<h2>This job touches {touches}</h2>
					<ul class="warnings">
						{#each warnings.notices as notice (notice.id)}
							<li>
								<Notice severity={notice.severity} text={notice.text} />
								<p class="muted small">
									Applies to {notice.refs.map(titleOf).join('; ')}.
									<a href={blockHref(notice.id)}>
										{nameOf(notice.manualId)}, page {notice.page}
									</a>
								</p>
							</li>
						{/each}
					</ul>
				{:else if warnings.missing.length < job.refs.length}
					<p class="muted small">
						The manuals print no warning or caution over what is pinned here, or inside it.
					</p>
				{/if}
				{#if warnings.missing.length > 0}
					<div class="unknown">
						<strong>Some references are not in the library any more,</strong> so their warnings are not
						known: {warnings.missing.map(titleOf).join('; ')}.
					</div>
				{/if}
			{/if}
		</section>
	{/if}

	<section aria-labelledby="refs">
		<h2 id="refs">Pinned references</h2>
		{#if job.refs.length === 0}
			<p class="planned">
				Nothing pinned yet. Use “Pin to job” on a section, table or figure.
			</p>
		{:else}
			<ul class="rows">
				{#each job.refs as ref (ref.id)}
					<li>
						<div>
							<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
							<a href={ref.href || blockHref(ref.id)}>{ref.title}</a>
							<div class="muted small">
								<a href={manualHref(ref.manualId)}>{nameOf(ref.manualId)}</a>{ref.page
									? `, page ${ref.page}`
									: ''}
							</div>
						</div>
						{#if id}
							<Button variant="link" size="sm"
							 class="quiet"
								aria-label="Remove {ref.title}"
								onclick={() => removeFromJob(id, ref.id)}>Remove</Button>
						{/if}
					</li>
				{/each}
			</ul>
		{/if}
	</section>
</div>

<style>
	h1 {
		overflow-wrap: anywhere;
	}

	.counts {
		margin-bottom: var(--fo-space-4);
	}

	.actions {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2);
	}

	.hint {
		margin: var(--fo-space-2) 0 0;
	}

	.edit {
		display: grid;
		grid-template-columns: minmax(0, 2fr) minmax(0, 1fr);
		gap: var(--fo-space-3) var(--fo-space-4);
		margin-top: var(--fo-space-5);
	}

	.edit :global(label) {
		display: grid;
	}

	.edit :global(.note) {
		grid-column: 1 / -1;
	}

	.edit :global(.note textarea) {
		resize: vertical;
	}

	.summary {
		margin-top: var(--fo-space-5);
	}

	.lines {
		white-space: pre-line;
	}

	.paper-only {
		display: none;
	}

	:global(.job-parts td) {
		overflow-wrap: anywhere;
	}

	:global(.job-parts .number),
	:global(.job-parts .stock),
	:global(.job-parts .from) {
		min-width: 9rem;
	}

	.sub {
		font-size: var(--fo-font-size-xs);
	}

	.flag {
		color: var(--fo-color-caution);
		font-weight: var(--fo-font-weight-medium);
	}

	:global(.job-parts .qty) {
		width: 6.5rem;
		text-align: right;
	}

	:global(.job-parts .qty input) {
		width: 5rem;
		text-align: right;
	}

	.times {
		display: none;
	}

	:global(.job-parts .end) {
		width: 5rem;
		text-align: right;
	}

	.unknown {
		padding: var(--fo-space-3) var(--fo-space-4);
		border-left: var(--fo-border-width-marker) solid var(--fo-color-danger);
		background: var(--fo-color-danger-soft);
		margin-top: var(--fo-space-4);
	}

	#warnings > p {
		margin: var(--fo-space-6) 0 0;
	}

	.warnings {
		display: grid;
		gap: var(--fo-space-4);
		margin: 0;
		padding: 0;
		list-style: none;
	}

	.warnings p {
		margin: var(--fo-space-1) 0 0;
	}

	.rows > li {
		display: flex;
		align-items: start;
		justify-content: space-between;
		gap: var(--fo-space-4);
		overflow-wrap: anywhere;
	}

	/* On a phone each part is a block of its own: what it is, then how many and where from. */
	@container main (max-width: 44rem) {
		.edit {
			grid-template-columns: minmax(0, 1fr);
		}

		:global(.job-parts thead) {
			display: none;
		}

		:global(.job-parts tbody tr) {
			display: grid;
			grid-template-columns: minmax(0, 1fr) auto;
			gap: var(--fo-space-1) var(--fo-space-4);
			padding: var(--fo-space-3);
			border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		}

		:global(.job-parts tbody tr:last-child) {
			border-bottom: 0;
		}

		:global(.job-parts tbody td) {
			width: auto;
			min-width: 0;
			padding: 0;
			border: 0;
		}

		:global(.job-parts .description) {
			grid-area: 2 / 1;
		}

		:global(.job-parts .stock) {
			grid-area: 3 / 1;
		}

		:global(.job-parts .from) {
			grid-area: 4 / 1;
		}

		:global(.job-parts tbody .qty) {
			grid-area: 1 / 2 / 4 / 3;
		}

		:global(.job-parts tbody .end) {
			grid-area: 4 / 2;
			place-self: end;
		}

		.times {
			display: inline;
		}
	}

	/* On paper: the job alone, in the light theme, without anything to press. */
	@media print {
		:global(html:has(.job-sheet)) {
			color-scheme: light !important;
		}

		:global(body:has(.job-sheet) > div > header),
		:global(body:has(.job-sheet) .skip),
		.actions,
		.hint,
		.edit,
		:global(.job-parts .end),
		.rows :global(button),
		.planned {
			display: none;
		}

		.paper-only {
			display: grid;
		}

		:global(main:has(.job-sheet)) {
			padding: 0;
		}

		a {
			text-decoration: none;
		}

		:global(.job-parts .qty input) {
			border: 0;
			padding: 0;
			appearance: textfield;
		}

		h2 {
			break-after: avoid;
		}

		:global(.job-parts tr),
		.warnings li,
		.rows li {
			break-inside: avoid;
		}
	}
</style>
