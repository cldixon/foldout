<script lang="ts">
	import { resolve } from '$app/paths';
	import { fileHref } from '#lib/blocks.ts';
	import { sourcePageHref } from '#lib/manual.ts';
	import { ui } from '#lib/state/ui.svelte.ts';
	import type { PageInfo } from '#lib/types.ts';
	import CopyLink from './CopyLink.svelte';

	/**
	 * The scanned page that a piece of the manual was read from, with that piece outlined. It opens
	 * beside what is being read and stays until it is closed, so several things can be checked in turn.
	 */
	interface Source {
		name: string;
		pages: PageInfo[];
	}

	const known = new Map<string, Promise<Source>>();

	function pagesOf(manualId: string): Promise<Source> {
		let source = known.get(manualId);
		if (!source) {
			source = fetch(resolve('/manuals/[id]/source.json', { id: manualId })).then((response) => {
				if (!response.ok) throw new Error(String(response.status));
				return response.json();
			});
			source.catch(() => known.delete(manualId));
			known.set(manualId, source);
		}
		return source;
	}

	const view = $derived(ui.source);
	/** The page in sight. It starts where the content is and can be turned from there. */
	let turned = $state<number | null>(null);
	const number = $derived(turned ?? view?.page ?? 1);
	let panel = $state<HTMLElement>();
	/** How large the page is drawn: 1 fits the drawer's width. A phone starts closer, to be readable. */
	let zoom = $state(1);
	const STEPS = [1, 1.5, 2, 3];
	let opener: Element | null = null;

	$effect(() => {
		void view;
		turned = null;
		zoom = window.innerWidth < 640 ? 2 : 1;
	});

	$effect(() => {
		if (view && panel && !panel.contains(document.activeElement)) {
			opener = document.activeElement;
			panel.focus();
		}
	});

	function close() {
		ui.source = null;
		// What opened the drawer may be hidden while the page is narrowed beside it, so wait for the
		// page to have its width back.
		const back = opener;
		requestAnimationFrame(() => {
			if (back instanceof HTMLElement && back.isConnected) back.focus({ preventScroll: true });
		});
	}

	function keys(event: KeyboardEvent) {
		if (!view || ui.palette) return;
		if (event.key === 'Escape') close();
	}

	/** Brings the outlined region into sight once the page has a size. */
	function reveal(element: SVGRectElement) {
		void zoom;
		element.scrollIntoView({ block: 'center', inline: 'center', behavior: 'instant' });
	}
</script>

<svelte:window onkeydown={keys} />

{#if view}
	<aside class="drawer" aria-label="Source page" tabindex="-1" bind:this={panel}>
		{#await pagesOf(view.manualId)}
			<header><p class="eyebrow">Source page</p></header>
			<p class="state muted">Loading the page…</p>
		{:then source}
			{const info = $derived(source.pages.find((p) => p.page === number))}
			{const boxes = $derived(view.regions.filter((r) => r.page === number))}
			<header>
				<div>
					<p class="eyebrow">Source page</p>
					<p class="title">
						<strong>Page {number}</strong>
						<span class="muted">of {source.pages.length} · {source.name}</span>
					</p>
				</div>
				<div class="turn">
					<button
						class="field"
						disabled={number <= 1}
						onclick={() => (turned = number - 1)}
						aria-label="Previous page">‹</button
					>
					<button
						class="field"
						disabled={number >= source.pages.length}
						onclick={() => (turned = number + 1)}
						aria-label="Next page">›</button
					>
					<button
						class="field"
						disabled={zoom <= STEPS[0]}
						onclick={() => (zoom = STEPS[STEPS.indexOf(zoom) - 1] ?? 1)}
						aria-label="Smaller">−</button
					>
					<button
						class="field"
						disabled={zoom >= STEPS[STEPS.length - 1]}
						onclick={() => (zoom = STEPS[STEPS.indexOf(zoom) + 1] ?? 3)}
						aria-label="Larger">+</button
					>
					<button class="field" onclick={close}>Close</button>
				</div>
			</header>

			<div class="scroll">
				{#if info?.image}
					<div
						class="sheet"
						style:aspect-ratio="{info.width} / {info.height}"
						style:width="{zoom * 100}%"
					>
						{#key info.page}
							<img
								src={fileHref(view.manualId, info.image)}
								alt="Page {number} of the PDF that this manual was read from"
							/>
						{/key}
						<svg viewBox="0 0 {info.width} {info.height}" aria-hidden="true">
							{#each boxes as { bbox: [left, top, right, bottom] }, i (i)}
								<rect
									x={left - 3}
									y={top - 3}
									width={right - left + 6}
									height={bottom - top + 6}
									rx="2"
									{@attach i === 0 ? reveal : undefined}
								/>
							{/each}
						</svg>
					</div>
				{:else if info}
					<p class="state">
						This page is not shown. {info.reason}
					</p>
				{:else}
					<p class="state">The manual has no page {number}.</p>
				{/if}
			</div>

			<footer>
				<p class="muted small">
					{#if boxes.length > 0}
						{view.label ?? 'This content'} was read from the outlined area.
					{:else if view.regions.length > 0}
						{view.label ?? 'This content'} is on page
						<button class="quiet" onclick={() => (turned = null)}>{view.page}</button>.
					{:else}
						The page of the PDF that this was read from.
					{/if}
				</p>
				<p class="links">
					<a class="quiet" href={sourcePageHref(view.manualId, number)}>Open in source pages</a>
					{#if view.link}<CopyLink href={view.link} label="Copy link to this content" />{/if}
				</p>
			</footer>
		{:catch}
			<header>
				<p class="eyebrow">Source page</p>
				<button class="field" onclick={close}>Close</button>
			</header>
			<p class="state">The page could not be loaded.</p>
		{/await}
	</aside>
{/if}

<style>
	.drawer {
		position: fixed;
		inset: 0 0 0 auto;
		z-index: 20;
		display: flex;
		flex-direction: column;
		width: min(42rem, 100%);
		
		background: var(--surface);
		border-left: 1px solid var(--line);
		box-shadow: -1rem 0 2.5rem rgb(0 0 0 / 0.14);
	}

	@media (min-width: 72rem) {
		.drawer {
			width: min(42rem, 50vw);
		}
	}

	.drawer:focus {
		outline: none;
	}

	header,
	footer {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: space-between;
		gap: 0.5rem 1rem;
		padding: 0.75rem 1rem;
	}

	header {
		border-bottom: 1px solid var(--line);
	}

	footer {
		border-top: 1px solid var(--line);
	}

	header p,
	footer p {
		margin: 0;
	}

	.title span {
		font-size: 0.875rem;
	}

	.turn,
	.links {
		display: flex;
		align-items: center;
		gap: 0.375rem;
	}

	.turn button:disabled {
		opacity: 0.4;
		cursor: default;
	}

	.scroll {
		flex: 1;
		overflow: auto;
		padding: 1rem;
		background: var(--sunken);
	}

	.sheet {
		position: relative;
		background: #fff;
		box-shadow: 0 0 0 1px var(--line);
	}

	.sheet img,
	.sheet svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	rect {
		fill: rgb(255 196 0 / 0.22);
		stroke: #b27b00;
		stroke-width: 1.5;
	}

	.state {
		padding: 2rem 1rem;
	}
</style>
