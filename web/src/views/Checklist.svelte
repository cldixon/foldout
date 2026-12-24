<script lang="ts">
	import Notice from '#lib/components/Notice.svelte';
	import { host, keep, kept, say, tell } from './host.svelte.ts';
	import Panel from './Panel.svelte';
	import type { ChecklistView } from './types.ts';

	/** A maintenance table to work through. What was done goes back to the chat as a report. */
	let { data }: { data: ChecklistView } = $props();

	type Mark = 'done' | 'problem';

	let marks = $state<Record<string, Mark>>((kept()?.marks as Record<string, Mark>) ?? {});
	let frequency = $derived(data.frequency);
	let sent = $state(false);

	/** A frequency as "2K hrs^1", where the mark after ^ is a footnote's. */
	const plain = (text: string) => text.replace(/\^\w+/g, '');
	const tidy = (text: string) => text.replace(/\s+/g, ' ').trim();

	const isTitle = (text: string) =>
		tidy(data.title).toLowerCase().endsWith(tidy(text).toLowerCase());

	/** With a frequency chosen: its checks, each with the headings over it and the notes under it. */
	const lines = $derived.by(() => {
		const all = data.lines.filter((line) => line.kind !== 'heading' || !isTitle(line.text));
		if (!frequency) return all;
		const shown: ChecklistView['lines'] = [];
		let headings: ChecklistView['lines'] = [];
		let due = false;
		for (const line of all) {
			if (line.kind === 'heading') {
				headings = [...headings.filter((h) => h.depth < line.depth), line];
			}
			if (line.kind !== 'note') due = line.kind === 'step' && line.frequency === frequency;
			if (due) shown.push(...headings.splice(0), line);
		}
		return shown;
	});
	const steps = $derived(lines.filter((line) => line.kind === 'step'));
	const marked = $derived(steps.filter((step) => marks[step.id]));

	function report(): string {
		const all = (title: string, mark?: Mark) => {
			const those = steps.filter((step) => marks[step.id] === mark);
			if (those.length === 0) return '';
			return `\n${title}:\n${those.map((s) => `- ${tidy(s.text)}`).join('\n')}`;
		};
		return (
			`${tidy(data.title)}${frequency ? `, ${plain(frequency)} checks` : ''}, ${data.manual.title}` +
			all('Problems', 'problem') +
			all('Done', 'done') +
			all('Not done')
		);
	}

	function mark(id: string, as: Mark) {
		if (marks[id] === as) delete marks[id];
		else marks[id] = as;
		sent = false;
		keep({ marks: $state.snapshot(marks) });
		tell(`The user's progress on the checklist so far:\n${report()}`);
	}

	async function send() {
		const answer = await say(`My report on ${report()}`).catch(() => ({ isError: true }));
		sent = !answer.isError;
	}
</script>

<Panel eyebrow="{data.manual.title} · Page {data.page}" title={tidy(data.title)} url={data.url}>
	{#each data.notices as notice, i (i)}
		<div class="notice"><Notice severity={notice.severity} text={notice.text} /></div>
	{/each}

	{#if data.frequencies.length > 1}
		<ul class="chips" aria-label="Frequency">
			{#each [null, ...data.frequencies] as each (each)}
				<li>
					<button
						class="chip"
						aria-pressed={frequency === each}
						onclick={() => {
							frequency = each;
							sent = false;
						}}>{each ? plain(each) : 'All'}</button
					>
				</li>
			{/each}
		</ul>
	{/if}

	<ul class="lines">
		{#each lines as line, i (i)}
			{#if line.kind === 'step'}
				<li class={['step', marks[line.id]]}>
					<label>
						<input
							type="checkbox"
							checked={marks[line.id] === 'done'}
							onchange={() => mark(line.id, 'done')}
						/>
						<span>
							<span class="text">{tidy(line.text)}</span>
							{#if !frequency}<span class="mono muted">{plain(line.frequency)}</span>{/if}
						</span>
					</label>
					<button
						class="chip"
						aria-pressed={marks[line.id] === 'problem'}
						onclick={() => mark(line.id, 'problem')}>Problem</button
					>
				</li>
			{:else}
				<li class={line.kind}>{tidy(line.text)}</li>
			{/if}
		{/each}
	</ul>

	{#snippet action()}
		<span class="muted">{marked.length} of {steps.length} checked</span>
		{#if marked.length > 0 && host.can.message}
			<button class="field primary" onclick={send} disabled={sent}>
				{sent ? 'Sent' : 'Send report to the chat'}
			</button>
		{/if}
	{/snippet}
</Panel>

<style>
	.notice {
		font-size: var(--fo-font-size-sm);
	}

	.chips {
		padding: var(--fo-space-3) var(--fo-space-4);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.chip {
		min-height: 2rem;
	}

	.lines {
		margin: 0;
		padding: 0;
		list-style: none;
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
	}

	.lines li {
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
	}

	.lines li:last-child {
		border-bottom: 0;
	}

	.heading,
	.note {
		padding: var(--fo-space-2) var(--fo-space-4);
	}

	.heading {
		background: var(--fo-color-sunken);
		font-weight: var(--fo-font-weight-semibold);
	}

	.note {
		padding-left: 3.125rem;
		color: var(--fo-color-muted);
	}

	.step {
		display: flex;
		align-items: center;
		gap: var(--fo-space-3);
		padding-right: var(--fo-space-4);
	}

	label {
		display: flex;
		flex: 1;
		align-items: center;
		gap: var(--fo-space-4);
		min-width: 0;
		min-height: 2.75rem;
		padding: var(--fo-space-2) 0 var(--fo-space-2) var(--fo-space-4);
		cursor: pointer;
	}

	label input {
		flex: none;
		width: 1.125rem;
		height: 1.125rem;
		margin: 0;
	}

	/* Under the check, as some are long and a phone is narrow. */
	.step .mono {
		display: block;
	}

	.done .text {
		color: var(--fo-color-muted);
	}

	.problem {
		background: var(--fo-color-danger-soft);
	}

	.problem .chip {
		border-color: var(--fo-color-danger);
		background: var(--fo-color-danger);
		color: var(--fo-color-surface);
	}

	span.muted {
		font-size: var(--fo-font-size-sm);
	}
</style>
