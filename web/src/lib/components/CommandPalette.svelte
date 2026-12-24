<script lang="ts">
	import { goto } from '$app/navigation';
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
	import { manualName, searchHref } from '#lib/manual.ts';
	import { grouped, KINDS, manualResult, matchManuals, type Result, type ResultKind } from '#lib/search.ts';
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
	let found = $state<Result[]>([]);
	let busy = $state(false);
	let failed = $state(false);
	let active = $state(0);

	/** The manual that the open page belongs to. The search can be kept to it. */
	const manual = $derived(page.data.manual);
	let everywhere = $state(false);
	const scope = $derived(manual && !everywhere ? manual : undefined);

	const query = $derived(q.trim());
	const results = $derived(
		query ? [...(scope ? [] : matchManuals(manuals, query)), ...found] : []
	);
	const groups = $derived(grouped(results));
	/** Without a query: what was opened lately, then the library. */
	const starters = $derived<{ label: string; results: Result[] }[]>(
		[
			{
				label: 'Opened lately on this device',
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
		active = 0;
		failed = false;
		if (!text) {
			found = [];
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
			active = flat.length ? (active + step + flat.length) % flat.length : 0;
			document.getElementById(`palette-${active}`)?.scrollIntoView({ block: 'nearest' });
		} else if (event.key === 'Enter') {
			event.preventDefault();
			const chosen = flat[active];
			if (chosen) open(chosen.href);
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
				aria-activedescendant={flat.length ? `palette-${active}` : undefined}
				bind:value={q}
				onkeydown={move}
			/>
			<button class="quiet" onclick={() => (ui.palette = false)}>Esc</button>
		</div>
		{#if manual}
			<div class="scope" role="group" aria-label="Where to search">
				<button class="chip" aria-pressed={!everywhere} onclick={() => (everywhere = false)}>
					In {manualName(manual)}
				</button>
				<button class="chip" aria-pressed={everywhere} onclick={() => (everywhere = true)}>
					All manuals
				</button>
			</div>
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
							onpointermove={() => (active = before + i)}
						>
							<span class="kind">{one(result.kind)}</span>
							<span class="what">
								<span class="line">
									{#if result.title}
										<strong class={{ mono: result.code }}>{result.title}</strong>
									{/if}
									{#if result.detail}<span>{result.detail}</span>{/if}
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
			{#if query && !busy && flat.length === 0}
				<p class="none">
					{failed
						? 'The search could not be reached. Try again in a moment.'
						: 'Nothing matched. Part numbers work with or without dashes.'}
				</p>
			{/if}
		</div>

		<footer>
			<span><kbd>↑</kbd> <kbd>↓</kbd> to move</span>
			<span><kbd>Enter</kbd> to open</span>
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
		border: 1px solid var(--line);
		border-radius: 12px;
		background: var(--surface);
		color: var(--ink);
		box-shadow: 0 1.5rem 4rem rgb(0 0 0 / 0.25);
		overflow: hidden;
	}

	dialog::backdrop {
		background: rgb(10 16 18 / 0.45);
	}

	.box {
		display: flex;
		flex-direction: column;
		max-height: inherit;
	}

	.ask {
		display: flex;
		align-items: center;
		gap: 0.5rem;
		padding: 0.5rem 0.75rem 0.5rem 1rem;
		border-bottom: 1px solid var(--line);
	}

	input {
		flex: 1;
		min-width: 0;
		padding: 0.5rem 0;
		border: 0;
		background: none;
		color: inherit;
		font: inherit;
		font-size: 1.125rem;
		outline: none;
	}

	.scope {
		display: flex;
		gap: 0.375rem;
		padding: 0.5rem 1rem 0;
	}

	.scope .chip {
		max-width: 60%;
		overflow: hidden;
		text-overflow: ellipsis;
		display: block;
		font: inherit;
		font-size: 0.8125rem;
		cursor: pointer;
	}

	.scope [aria-pressed='true'] {
		border-color: var(--accent);
		background: var(--accent-soft);
		color: var(--accent);
		font-weight: 600;
	}

	.results {
		flex: 1;
		overflow-y: auto;
		padding: 0.5rem;
		min-height: 6rem;
	}

	.eyebrow {
		margin: 0.5rem 0.5rem 0.25rem;
	}

	a[role='option'] {
		display: grid;
		grid-template-columns: 4.25rem minmax(0, 1fr);
		gap: 0.75rem;
		padding: 0.4375rem 0.5rem;
		border-radius: 6px;
		color: inherit;
		text-decoration: none;
	}

	a[aria-selected='true'] {
		background: var(--accent-soft);
	}

	.kind {
		padding-top: 0.125rem;
		color: var(--muted);
		font-size: 0.75rem;
	}

	.what {
		display: grid;
		gap: 0.0625rem;
		min-width: 0;
	}

	.line {
		display: flex;
		flex-wrap: wrap;
		gap: 0 0.625rem;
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
		font-size: 0.875rem;
	}

	.where {
		color: var(--muted);
		font-size: 0.8125rem;
	}

	.none {
		margin: 0;
		padding: 1.5rem 0.5rem;
		color: var(--muted);
	}

	footer {
		display: flex;
		flex-wrap: wrap;
		gap: 0.25rem 1.25rem;
		align-items: center;
		padding: 0.5rem 1rem;
		border-top: 1px solid var(--line);
		background: var(--sunken);
		color: var(--muted);
		font-size: 0.8125rem;
	}

	footer a {
		margin-left: auto;
	}

	@media (max-width: 40rem) {
		dialog {
			margin-top: 0.75rem;
			max-height: calc(100dvh - 1.5rem);
		}

		footer span {
			display: none;
		}
	}
</style>
