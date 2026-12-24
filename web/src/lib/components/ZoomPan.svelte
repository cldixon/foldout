<script lang="ts">
	import { untrack, type Snippet } from 'svelte';
	import { on } from 'svelte/events';
	import type { Bbox } from '#lib/types.ts';
	import {
		clampView,
		frame,
		glance as glanceAt,
		panBy,
		pointAt,
		scaleOf,
		whole,
		zoomAt,
		type Pane,
		type View
	} from '#lib/zoom.ts';

	/**
	 * A pane to look closer at a drawing through: wheel, pinch, drag, double-click and keys. It fills
	 * its parent, which has to have a size. Until something zooms, and without JavaScript, it shows
	 * the whole drawing.
	 *
	 * The drawing is made larger by its width, not by a CSS scale, so a vector stays sharp in every
	 * browser and what is drawn over it is laid out together with it.
	 */
	let {
		box,
		view = $bindable(),
		label,
		alone = false,
		ontap,
		children
	}: {
		/** The area of the drawing to show, in its own units. */
		box: Bbox;
		view: View;
		label: string;
		/** True when no page scrolls behind the pane, so it can have the plain wheel and every touch. */
		alone?: boolean;
		/** A click or tap at a point of the drawing. `reach` is how far off it may be, in its units. */
		ontap?: (at: { x: number; y: number; reach: number }, event: MouseEvent) => void;
		children: Snippet;
	} = $props();

	let element = $state<HTMLElement>();
	/** Whether the next change of the view is animated. What follows a hand is not. */
	let gliding = $state(false);
	let hint = $state('');

	const width = $derived(box[2] - box[0]);
	const height = $derived(box[3] - box[1]);
	const zoomed = $derived(view.zoom > 1);

	const pane = (): Pane => ({
		box,
		width: element?.clientWidth ?? 0,
		height: element?.clientHeight ?? 0
	});

	function show(next: View, glide = false) {
		gliding = glide;
		view = next;
	}

	/** Zooms about the middle of the pane. */
	export function zoomBy(factor: number) {
		const { width, height } = pane();
		show(zoomAt(view, pane(), view.zoom * factor, width / 2, height / 2), true);
	}

	export function reset(glide = true) {
		show(whole(box), glide);
	}

	/** Brings all the boxes into view. With `readable`, comes in until print can be read. */
	export function reveal(boxes: Bbox[], readable = false) {
		// Print on a drawing is 8 points high or so, which this makes about as large as body text.
		show(frame(view, pane(), boxes, readable ? 2 : 0), true);
	}

	/** Brings the nearest of the boxes into view, if none is. */
	export function glance(boxes: Bbox[]) {
		const next = glanceAt(view, pane(), boxes);
		if (next !== view) show(next, true);
	}

	/** Where something happened, from the pane's top left. */
	function place(event: { clientX: number; clientY: number }): [number, number] {
		const edge = element!.getBoundingClientRect();
		return [event.clientX - edge.left - element!.clientLeft, event.clientY - edge.top - element!.clientTop];
	}

	/** The fingers, or the mouse button, that are down. */
	const down = new Map<number, [number, number]>();
	let start: [number, number] = [0, 0];
	/** Whether they have moved the drawing, so that letting go is not a click. */
	let moved = false;
	let dragging = $state(false);
	let touch = false;
	let tapped = { time: 0, at: [0, 0] };

	function press(event: PointerEvent) {
		if (event.pointerType === 'mouse' && event.button !== 0) return;
		const at = place(event);
		touch = event.pointerType === 'touch';
		if (down.size === 0) {
			start = at;
			moved = false;
		}
		down.set(event.pointerId, at);
		gliding = false;
	}

	function move(event: PointerEvent) {
		const before = down.get(event.pointerId);
		if (!before) return;
		// A button let go outside the pane before the drag had begun is not told to the pane.
		if (event.pointerType === 'mouse' && event.buttons === 0) return release(event);
		const at = place(event);
		if (down.size === 1) {
			// A hand is never quite still, so a short way is still a click.
			if (!moved && Math.hypot(at[0] - start[0], at[1] - start[1]) < (touch ? 8 : 4)) return;
			if (!moved && zoomed) {
				moved = dragging = true;
				element!.setPointerCapture(event.pointerId);
			}
			show(panBy(view, pane(), at[0] - before[0], at[1] - before[1]));
		} else if (down.size === 2) {
			moved = true;
			const other = [...down].find(([id]) => id !== event.pointerId)![1];
			const apart = (a: [number, number]) => Math.max(Math.hypot(a[0] - other[0], a[1] - other[1]), 1);
			const panned = panBy(view, pane(), (at[0] - before[0]) / 2, (at[1] - before[1]) / 2);
			show(
				zoomAt(
					panned,
					pane(),
					(view.zoom * apart(at)) / apart(before),
					(at[0] + other[0]) / 2,
					(at[1] + other[1]) / 2
				)
			);
		}
		down.set(event.pointerId, at);
	}

	function release(event: PointerEvent) {
		if (!down.delete(event.pointerId) || down.size > 0) return;
		dragging = false;
		if (moved || event.type !== 'pointerup') return;
		// Counted here because not every touch browser sends a double-click.
		const at = place(event);
		const again =
			event.timeStamp - tapped.time < 350 &&
			Math.hypot(at[0] - tapped.at[0], at[1] - tapped.at[1]) < 24;
		if (again) show(zoomAt(view, pane(), view.zoom * 2, ...at), true);
		tapped = { time: again ? 0 : event.timeStamp, at };
	}

	function click(event: MouseEvent) {
		// One made before the scripts ran came without the press that says what made it.
		if (!event.isTrusted) touch = matchMedia('(pointer: coarse)').matches;
		const at = place(event);
		ontap?.(
			{ ...pointAt(view, pane(), ...at), reach: (touch ? 22 : 6) / scaleOf(pane(), view.zoom) },
			event
		);
	}

	const STEP = 60;
	const KEYS: Record<string, () => void> = {
		'+': () => zoomBy(1.5),
		'=': () => zoomBy(1.5),
		'-': () => zoomBy(1 / 1.5),
		'0': () => reset(),
		ArrowLeft: () => show(panBy(view, pane(), STEP, 0), true),
		ArrowRight: () => show(panBy(view, pane(), -STEP, 0), true),
		ArrowUp: () => show(panBy(view, pane(), 0, STEP), true),
		ArrowDown: () => show(panBy(view, pane(), 0, -STEP), true)
	};

	function keys(event: KeyboardEvent) {
		if (event.ctrlKey || event.metaKey || event.altKey || !Object.hasOwn(KEYS, event.key)) return;
		// With the whole drawing in view there is nowhere to move, so the arrows scroll the page.
		if (event.key.startsWith('Arrow') && !zoomed) return;
		event.preventDefault();
		KEYS[event.key]();
	}

	let hiding: ReturnType<typeof setTimeout> | undefined;

	/**
	 * The plain wheel keeps scrolling the page, because the drawing fills most of a window and would
	 * catch everyone on their way past it. Ctrl or ⌘ with the wheel zooms, which is also what browsers
	 * send for a pinch on a trackpad. With no page behind the pane the plain wheel zooms as well.
	 */
	function wheel(event: WheelEvent) {
		if (!alone && !event.ctrlKey && !event.metaKey) {
			hint = /Mac|iPhone|iPad/.test(navigator.platform)
				? 'Hold ⌘ and scroll to zoom'
				: 'Hold Ctrl and scroll to zoom';
			clearTimeout(hiding);
			hiding = setTimeout(() => (hint = ''), 1200);
			return;
		}
		event.preventDefault();
		hint = '';
		// A notch of a wheel is a hundred or so and a trackpad sends a few at a time.
		const amount = event.deltaY * (event.deltaMode === 1 ? 16 : 1);
		const factor = Math.exp(-Math.min(Math.max(amount, -25), 25) * 0.01);
		show(zoomAt(view, pane(), view.zoom * factor, ...place(event)));
	}

	/** Two fingers are a pinch for the drawing. One still scrolls the page until it is zoomed. */
	function fingers(event: TouchEvent) {
		if (event.touches.length > 1 && event.cancelable) event.preventDefault();
	}

	// Svelte listens for these passively, and they have to be able to stop the page from moving.
	$effect(() => {
		if (!element) return;
		const off = [
			on(element, 'wheel', wheel, { passive: false }),
			on(element, 'touchstart', fingers, { passive: false }),
			on(element, 'touchmove', fingers, { passive: false })
		];
		// The pane changes size with the window, the source drawer and full screen.
		const sizes = new ResizeObserver(() => untrack(() => show(clampView(view, pane()))));
		sizes.observe(element);
		return () => {
			off.forEach((stop) => stop());
			sizes.disconnect();
			clearTimeout(hiding);
		};
	});
</script>

<!-- The pane takes focus so that keys can move the drawing. All they do has a button too. -->
<!-- svelte-ignore a11y_no_noninteractive_tabindex, a11y_no_noninteractive_element_interactions -->
<div
	data-early
	class={['pane', { zoomed, dragging, alone }]}
	role="group"
	tabindex="0"
	aria-label={label}
	aria-keyshortcuts="+ - 0"
	bind:this={element}
	onpointerdown={press}
	onpointermove={move}
	onpointerup={release}
	onpointercancel={release}
	onclickcapture={(event) => {
		// The click that ends a drag. One from a key or a screen reader has no detail.
		if (moved && event.detail > 0) event.stopPropagation();
	}}
	onclick={click}
	onkeydown={keys}
>
	<div
		class={['stage', { gliding }]}
		style:--zoom={view.zoom}
		style:--ratio={width / height}
		style:transform="translate({((box[0] - view.x) / width) * 100}%, {((box[1] - view.y) / height) *
			100}%)"
		ontransitionend={() => (gliding = false)}
	>
		{@render children()}
	</div>
	{#if hint}<p class="hint" aria-hidden="true">{hint}</p>{/if}
</div>

<style>
	.pane {
		position: relative;
		container-type: size;
		width: 100%;
		height: 100%;
		/* Clipped, not hidden: a hidden overflow is still scrolled when something in it takes focus. */
		overflow: hidden;
		overflow: clip;
		background: var(--fo-color-paper);
		color: var(--fo-color-on-paper);
		touch-action: pan-x pan-y;
		user-select: none;
		-webkit-user-select: none;
	}

	.pane:focus-visible {
		outline-color: var(--fo-color-on-paper);
		outline-offset: calc(-1 * var(--fo-border-width-strong));
	}

	.zoomed {
		cursor: grab;
	}

	.zoomed,
	.alone {
		touch-action: none;
	}

	.dragging,
	.dragging :global(*) {
		cursor: grabbing;
	}

	/* As large as the pane allows, whatever the drawing's shape, and then as many times that as the
	   zoom says. It has its own paper, because a moved element is blended only with what is in it. */
	.stage {
		position: absolute;
		top: 50%;
		left: 50%;
		width: calc(var(--zoom) * min(100cqw, 100cqh * var(--ratio)));
		aspect-ratio: var(--ratio);
		overflow: hidden;
		background: var(--fo-color-paper);
	}

	.gliding {
		transition:
			width calc(2 * var(--fo-duration-base)) ease-out,
			transform calc(2 * var(--fo-duration-base)) ease-out;
	}

	.hint {
		position: absolute;
		bottom: var(--fo-space-4);
		left: 50%;
		margin: 0;
		padding: var(--fo-space-1) var(--fo-space-3);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		font-size: var(--fo-font-size-sm);
		white-space: nowrap;
		pointer-events: none;
		transform: translateX(-50%);
	}

	@media (prefers-reduced-motion: reduce) {
		.gliding {
			transition: none;
		}
	}
</style>
