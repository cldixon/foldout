<script lang="ts">
	import ChevronLeft from '@lucide/svelte/icons/chevron-left';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import Minus from '@lucide/svelte/icons/minus';
	import Plus from '@lucide/svelte/icons/plus';
	import { Button } from '#lib/components/ui/button/index.ts';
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
					<Button variant="outline" size="lg"
					
						disabled={number <= 1}
						onclick={() => (turned = number - 1)}
						aria-label="Previous page"><ChevronLeft /></Button>
					<Button variant="outline" size="lg"
					
						disabled={number >= source.pages.length}
						onclick={() => (turned = number + 1)}
						aria-label="Next page"><ChevronRight /></Button>
					<Button variant="outline" size="lg"
					
						disabled={zoom <= STEPS[0]}
						onclick={() => (zoom = STEPS[STEPS.indexOf(zoom) - 1] ?? 1)}
						aria-label="Smaller"><Minus /></Button>
					<Button variant="outline" size="lg"
					
						disabled={zoom >= STEPS[STEPS.length - 1]}
						onclick={() => (zoom = STEPS[STEPS.indexOf(zoom) + 1] ?? 3)}
						aria-label="Larger"><Plus /></Button>
					<Button variant="outline" size="lg" onclick={close}>Close</Button>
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
						<svg class="on-paper" viewBox="0 0 {info.width} {info.height}" aria-hidden="true">
							{#each boxes as { bbox: [left, top, right, bottom] }, i (i)}
								<rect
									x={left - 3}
									y={top - 3}
									width={right - left + 6}
									height={bottom - top + 6}
									class="lit"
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
						<Button variant="link" size="sm" class="quiet" onclick={() => (turned = null)}>{view.page}</Button>.
					{:else}
						Source page
					{/if}
				</p>
				<p class="links">
					<Button variant="link" size="sm" class="quiet" href={sourcePageHref(view.manualId, number)}>Open in source pages</Button>
					{#if view.link}<CopyLink href={view.link} label="Copy link to this content" />{/if}
				</p>
			</footer>
		{:catch}
			<header>
				<p class="eyebrow">Source page</p>
				<Button variant="outline" size="lg" onclick={close}>Close</Button>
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
		background: var(--fo-color-surface);
		border-left: var(--fo-border-width-hairline) solid var(--fo-color-edge);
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
		gap: var(--fo-space-2) var(--fo-space-4);
		padding: var(--fo-space-3) var(--fo-space-4);
	}

	header {
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	footer {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	header p,
	footer p {
		margin: 0;
	}

	.title span {
		font-size: var(--fo-font-size-md);
	}

	.turn,
	.links {
		display: flex;
		align-items: center;
		gap: var(--fo-space-2);
	}

	.scroll {
		flex: 1;
		overflow: auto;
		padding: var(--fo-space-4);
		background: var(--fo-color-sunken);
	}

	.sheet {
		position: relative;
		background: var(--fo-color-paper);
		outline: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.sheet img,
	.sheet svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}

	.sheet img {
		mix-blend-mode: multiply;
	}

	.state {
		padding: var(--fo-space-8) var(--fo-space-4);
	}
</style>
