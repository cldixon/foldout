<script lang="ts">
	import { Kbd } from '#lib/components/ui/kbd/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { manualName, searchHref } from '#lib/manual.ts';
	import { grouped, KINDS, manualResult, matchManuals, type Found, type Result, type ResultKind } from '#lib/search.ts';
	import { loadRecents, recents } from '#lib/state/recents.svelte.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import type { ManualSummary } from '#lib/types.ts';

	/**
	 * Search from anywhere, opened with Ctrl+K or ⌘K. Results come as the query is typed, sorted
	 * into manuals, parts, figures, sections and text.
	 */
	let { manuals }: { manuals: ManualSummary[] } = $props();

	let dialog = $state<HTMLDialogElement>();
	let q = $state('');
	const NOTHING: Found = { results: [], missing: false, close: [] };
	let found = $state.raw<Found>(NOTHING);
	let busy = $state(false);
	let failed = $state(false);
	/** The result chosen with the arrow keys, or -1. */
	let chosen = $state(-1);

	/** The manual that the open page belongs to. The search can be kept to it. */
	const manual = $derived(page.data.manual);
	let everywhere = $state(false);
	const scope = $derived(manual && !everywhere ? manual : undefined);

	const query = $derived(q.trim());
	const results = $derived(
		query ? [...(scope ? [] : matchManuals(manuals, query)), ...found.results] : []
	);
	const groups = $derived([
		...(query && found.close.length > 0
			? [{ label: 'One character off', results: found.close }]
			: []),
		...grouped(results)
	]);
	/** Without a query: what was opened lately, then the library. */
	const starters = $derived<{ label: string; results: Result[] }[]>(
		[
			{
				label: 'Recent',
				results: recents.list.slice(0, 5).map((r) => ({
					key: `recent:${r.href}`,
					kind: r.kind as ResultKind,
					title: r.title,
					detail: '',
					where: r.detail,
					snippet: [],
					href: r.href
				}))
			},
			{ label: 'Manuals', results: manuals.slice(0, 6).map(manualResult) }
		].filter((group) => group.results.length > 0)
	);
	const shown = $derived(query ? groups : starters);
	const flat = $derived(shown.flatMap((group) => group.results));
	/** What Enter opens without a choice: only the part whose whole number was typed. */
	const sure = $derived.by(() => {
		const exact = query && !busy ? flat.filter((result) => result.exact) : [];
		return exact.length === 1 ? flat.indexOf(exact[0]) : -1;
	});
	const active = $derived(chosen >= 0 ? chosen : sure);
	const one = (kind: string) => KINDS.find((k) => k.kind === kind)?.one ?? '';

	$effect(() => {
		if (!dialog) return;
		if (ui.palette && !dialog.open) {
			loadRecents();
			everywhere = false;
			dialog.showModal();
		} else if (!ui.palette && dialog.open) {
			dialog.close();
		}
	});

	$effect(() => {
		const text = query;
		const manualId = scope?.id;
		chosen = -1;
		failed = false;
		if (!text) {
			found = NOTHING;
			busy = false;
			return;
		}
		busy = true;
		const stop = new AbortController();
		const wait = setTimeout(async () => {
			try {
				const params = new URLSearchParams({ q: text });
				if (manualId) params.set('manual', manualId);
				const response = await fetch(`${resolve('/search.json')}?${params}`, {
					signal: stop.signal
				});
				if (!response.ok) throw new Error(String(response.status));
				found = await response.json();
				busy = false;
			} catch (cause) {
				if (stop.signal.aborted) return;
				console.error(cause);
				failed = true;
				busy = false;
			}
		}, 120);
		return () => {
			clearTimeout(wait);
			stop.abort();
		};
	});

	function shortcut(event: KeyboardEvent) {
		if ((event.metaKey || event.ctrlKey) && event.key.toLowerCase() === 'k') {
			event.preventDefault();
			ui.source = null;
			ui.palette = !ui.palette;
		} else if (event.key === '/' && !ui.palette) {
			const target = event.target as HTMLElement;
			if (target.closest('input, textarea, select, [contenteditable]')) return;
			event.preventDefault();
			ui.source = null;
			ui.palette = true;
		}
	}

	function open(href: string) {
		ui.palette = false;
		q = '';
		// eslint-disable-next-line svelte/no-navigation-without-resolve
		goto(href);
	}

	function move(event: KeyboardEvent) {
		if (event.key === 'ArrowDown' || event.key === 'ArrowUp') {
			event.preventDefault();
			const step = event.key === 'ArrowDown' ? 1 : -1;
			if (flat.length === 0) return;
			chosen = active < 0 && step < 0 ? flat.length - 1 : (active + step + flat.length) % flat.length;
			document.getElementById(`palette-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const result = flat[active];
			if (result) open(result.href);
			else if (query) open(searchHref(query, scope?.id));
		}
	}
</script>

<svelte:window onkeydown={shortcut} />

<dialog
	bind:this={dialog}
	aria-label="Search"
	onclose={() => (ui.palette = false)}
	onclick={(event) => {
		if (event.target === dialog) ui.palette = false;
	}}
>
	<div class="box">
		<div class="ask">
			<input
				type="search"
				aria-label="Search manuals, parts, figures and sections"
				placeholder="Part number, stock number, figure, section or words"
				autocomplete="off"
				spellcheck="false"
				role="combobox"
				aria-expanded="true"
				aria-controls="palette-results"
				aria-activedescendant={flat[active] ? `palette-${active}` : undefined}
				bind:value={q}
				onkeydown={move}
			/>
			<Button variant="link" size="sm" class="quiet" onclick={() => (ui.palette = false)}>Esc</Button>
		</div>
		{#if manual}
			<div class="scope" role="group" aria-label="Where to search">
				<Button variant="outline" size="sm" class="chip" aria-pressed={!everywhere} onclick={() => (everywhere = false)}>
					In {manualName(manual)}
				</Button>
				<Button variant="outline" size="sm" class="chip" aria-pressed={everywhere} onclick={() => (everywhere = true)}>
					All manuals
				</Button>
			</div>
		{/if}

		{#if query && !busy && found.missing}
			<p class="missing" role="status">
				No part or stock number in {scope ? 'this manual' : 'the library'} is
				<strong class="mono">{query}</strong>.
			</p>
		{/if}
		<div class="results" id="palette-results" role="listbox" aria-label="Results">
			{#each shown as group, g (group.label)}
				{const before = $derived(
					shown.slice(0, g).reduce((n, earlier) => n + earlier.results.length, 0)
				)}
				<div role="group" aria-label={group.label}>
					<p class="eyebrow">{group.label}</p>
					{#each group.results as result, i (result.key)}
						<a
							id="palette-{before + i}"
							role="option"
							aria-selected={active === before + i}
							href={result.href}
							onclick={(event) => {
								event.preventDefault();
								open(result.href);
							}}
						>
							<span class="kind">{one(result.kind)}</span>
							<span class="what">
								<span class="line">
									{#if result.title}
										<strong class={{ mono: result.code }}>{result.title}</strong>
									{/if}
									{#if result.detail}<span>{result.detail}</span>{/if}
									{#if result.only}<strong>Only for {result.only.join(', ')}</strong>{/if}
								</span>
								{#if result.snippet.length > 0}
									<span class="snippet">
										{#each result.snippet as part, n (n)}{#if part.hit}<mark>{part.text}</mark
												>{:else}{part.text}{/if}{/each}
									</span>
								{/if}
								{#if result.where}<span class="where">{result.where}</span>{/if}
							</span>
						</a>
					{/each}
				</div>
			{/each}
			{#if query && !busy && flat.length === 0 && !found.missing}
				<p class="none">
					{failed
						? 'The search could not be reached. Try again in a moment.'
						: 'Nothing matched. Part numbers work with or without dashes.'}
				</p>
			{/if}
		</div>

		<footer>
			<span><Kbd>↑</Kbd> <Kbd>↓</Kbd> to move</span>
			<span><Kbd>Enter</Kbd> {active < 0 && query ? 'for all results' : 'to open'}</span>
			{#if query}
				<a
					href={searchHref(query, scope?.id)}
					onclick={(event) => {
						event.preventDefault();
						open(searchHref(query, scope?.id));
					}}
				>
					All results for “{query}”
				</a>
			{:else}
				<span aria-live="polite">{busy ? 'Searching…' : ''}</span>
			{/if}
		</footer>
	</div>
</dialog>

<style>
	dialog {
		width: min(44rem, calc(100% - 1.5rem));
		max-height: min(40rem, calc(100dvh - 4rem));
		margin: 10vh auto auto;
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-frame);
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		overflow: hidden;
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 0.5);
	}

	.box {
		display: flex;
		flex-direction: column;
		max-height: inherit;
	}

	.ask {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
		padding: var(--fo-space-2) var(--fo-space-3) var(--fo-space-2) var(--fo-space-4);
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	input {
		flex: 1;
		min-width: 0;
		padding: var(--fo-space-2) 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-size: var(--fo-font-size-lg);
		outline: none;
	}

	.scope {
		display: flex;
		gap: var(--fo-space-2);
		padding: var(--fo-space-2) var(--fo-space-4) 0;
	}

	.scope :global(.chip) {
		display: block;
		max-width: 60%;
		overflow: hidden;
		text-overflow: ellipsis;
	}

	.results {
		flex: 1;
		overflow-y: auto;
		padding: var(--fo-space-1) 0 var(--fo-space-2);
		min-height: 6rem;
	}

	.eyebrow {
		margin: var(--fo-space-3) var(--fo-space-4) var(--fo-space-1);
	}

	a[role='option'] {
		display: grid;
		grid-template-columns: 4rem minmax(0, 1fr);
		gap: var(--fo-space-3);
		padding: var(--fo-space-2) var(--fo-space-4);
		font-size: var(--fo-font-size-md);
		line-height: var(--fo-line-height-snug);
		text-decoration: none;
	}

	a[role='option']:hover {
		background: var(--fo-color-sunken);
	}

	a[role='option'][aria-selected='true'] {
		background: var(--fo-color-highlight);
		box-shadow: inset var(--fo-border-width-marker) 0 var(--fo-color-focus);
		color: var(--fo-color-on-highlight);
	}

	a[aria-selected='true'] :is(.kind, .where) {
		color: inherit;
	}

	a[aria-selected='true'] mark {
		background: none;
		text-decoration: underline 2px;
	}

	.kind {
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-xs);
		line-height: 1.6;
	}

	.what {
		display: grid;
		gap: 0.0625rem;
		min-width: 0;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		gap: 0 var(--fo-space-3);
	}

	.line strong {
		overflow-wrap: anywhere;
	}

	.snippet {
		display: -webkit-box;
		-webkit-line-clamp: 2;
		line-clamp: 2;
		-webkit-box-orient: vertical;
		overflow: hidden;
		font-size: var(--fo-font-size-md);
	}

	.where {
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
	}

	.missing {
		margin: 0;
		padding: var(--fo-space-3) var(--fo-space-4) 0;
		overflow-wrap: anywhere;
	}

	.none {
		margin: 0;
		padding: var(--fo-space-6) var(--fo-space-4);
		color: var(--fo-color-muted);
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		gap: var(--fo-space-1) var(--fo-space-5);
		align-items: center;
		padding: var(--fo-space-2) var(--fo-space-4);
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-sunken);
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
	}

	footer a {
		margin-left: auto;
	}

	@media (max-width: 40rem) {
		dialog {
			margin-top: var(--fo-space-3);
			max-height: calc(100dvh - 1.5rem);
		}

		footer span {
			display: none;
		}
	}
</style>
