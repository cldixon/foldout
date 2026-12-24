<script lang="ts">
	import { plural } from '#lib/text.ts';
	import { host, keep, kept, say, tell } from './host.svelte.ts';
	import Panel from './Panel.svelte';
	import type { Part, PartsView } from './types.ts';

	/** Parts to filter and pick from. What is picked goes back to the chat as a list. */
	let { data }: { data: PartsView } = $props();

	/** How many rows a chat shows before the reader asks for the rest. */
	const FEW = 8;

	/** The quantity wanted of each part that is picked, by the row's id. */
	let picks = $state<Record<string, number>>((kept()?.picks as Record<string, number>) ?? {});
	let filter = $state('');
	let all = $state(false);
	let sent = $state(false);

	const manuals = $derived(new Set(data.parts.map((p) => p.manual)));
	const figures = $derived(new Set(data.parts.map((p) => p.figure)));

	const squeeze = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');
	const found = $derived.by(() => {
		const words = filter.split(/\s+/).map(squeeze).filter(Boolean);
		return data.parts.filter((p) => {
			const text = squeeze([p.item, p.part_number, p.description, ...(p.nsns ?? [])].join(' '));
			return words.every((word) => text.includes(word));
		});
	});
	const rows = $derived(all || host.fullscreen || filter ? found : found.slice(0, FEW));
	const picked = $derived(data.parts.filter((p) => p.id in picks));

	function changed() {
		sent = false;
		keep({ picks: $state.snapshot(picks) });
		tell(picked.length > 0 ? `The user has picked these parts:\n${list()}` : 'The user has picked no parts.');
	}

	function toggle(part: Part) {
		if (part.id in picks) delete picks[part.id];
		else picks[part.id] = Math.max(1, Number.parseInt(part.quantity ?? '') || 1);
		changed();
	}

	function list(): string {
		return picked
			.map((p) => {
				const nsn = p.nsns?.length ? `, NSN ${p.nsns.join(' or ')}` : '';
				const cage = p.cagec ? `, CAGE ${p.cagec}` : '';
				const where = `${p.manual}, figure ${p.figure}, item ${p.item}`;
				return `- ${picks[p.id]} × ${p.part_number} ${p.description}${nsn}${cage} (${where})`;
			})
			.join('\n');
	}

	async function send() {
		const answer = await say(`Here is my pick list:\n${list()}`).catch(() => ({ isError: true }));
		sent = !answer.isError;
	}
</script>

<Panel
	eyebrow={manuals.size === 1 ? [...manuals].join('') : plural(manuals.size, 'manual')}
	title={data.title}
	url={data.url}
>
	{#snippet tools()}
		{#if data.parts.length > FEW}
			<input
				class="field"
				type="search"
				placeholder="Filter {data.parts.length} parts"
				aria-label="Filter parts"
				bind:value={filter}
			/>
		{/if}
	{/snippet}

	<table class="grid">
		<thead>
			<tr>
				<th class="pick"><span class="sr-only">Pick</span></th>
				<th class="item">Item</th>
				<th>Part</th>
				<th class="qty">Qty</th>
			</tr>
		</thead>
		<tbody>
			{#each rows as part (part.id)}
				<tr class={{ picked: part.id in picks }}>
					<td class="pick">
						<label>
							<input
								type="checkbox"
								checked={part.id in picks}
								onchange={() => toggle(part)}
								aria-label="Pick {part.part_number}"
							/>
						</label>
					</td>
					<td class="item mono">
						{#if figures.size > 1}<span class="muted">{part.figure}/</span>{/if}{part.item}
					</td>
					<td>
						<span style:padding-left="{part.indent * 0.75}rem">{part.description}</span>
						{#if part.usable_on}
							<span class="muted">({part.usable_on.join(', ')})</span>
						{/if}
						<div class="mono muted" style:padding-left="{part.indent * 0.75}rem">
							{[part.part_number, ...(part.nsns ?? [])].join(' · ')}
						</div>
						{#if manuals.size > 1}<div class="muted">{part.manual}</div>{/if}
					</td>
					<td class="qty mono">
						{#if part.id in picks}
							<input
								class="field mono"
								type="number"
								min="1"
								aria-label="Quantity of {part.part_number}"
								bind:value={
									() => picks[part.id],
									(quantity) => (picks[part.id] = Math.max(1, Math.floor(quantity || 1)))
								}
								onchange={changed}
							/>
						{:else}
							{part.quantity ?? ''}
						{/if}
					</td>
				</tr>
			{:else}
				<tr><td colspan="4" class="muted">No part matches that filter.</td></tr>
			{/each}
		</tbody>
	</table>
	{#if rows.length < found.length}
		<p><button class="quiet" onclick={() => (all = true)}>Show all {found.length} parts</button></p>
	{/if}

	{#snippet action()}
		{#if picked.length > 0 && host.can.message}
			<button class="field primary" onclick={send} disabled={sent}>
				{sent ? 'Sent' : `Send ${plural(picked.length, 'part')} to the chat`}
			</button>
		{:else}
			<span class="muted">{picked.length > 0 ? `${picked.length} picked` : 'Pick parts to list them'}</span>
		{/if}
	{/snippet}
</Panel>

<style>
	input[type='search'] {
		flex: 0 1 14rem;
		min-height: 2.25rem;
	}

	.grid .pick {
		width: 3rem;
		padding: 0;
	}

	/* The whole cell can be tapped. */
	.pick label {
		display: grid;
		place-items: center;
		min-height: 2.75rem;
		cursor: pointer;
	}

	.pick input {
		width: 1.125rem;
		height: 1.125rem;
		margin: 0;
	}

	.item {
		width: 4rem;
		padding-left: 0 !important;
	}

	td {
		overflow-wrap: anywhere;
	}

	.grid .qty {
		width: 5.5rem;
		padding-right: var(--fo-space-4);
		text-align: right;
	}

	.qty input {
		width: 4rem;
		margin: -0.25rem 0;
		text-align: right;
	}

	.picked td {
		background: var(--fo-color-highlight-soft);
	}

	.picked .muted {
		color: inherit;
	}

	p {
		margin: 0;
		padding: var(--fo-space-2) var(--fo-space-3);
	}

	span.muted {
		font-size: var(--fo-font-size-sm);
	}
</style>
