<script lang="ts">
	import type { Snippet } from 'svelte';
	import type { Bbox } from '#lib/types.ts';

	/**
	 * A drawing's picture, cut to `crop`. `full` is the area that the picture file covers. Both are in
	 * the units of the printed page, so anything drawn over it in those units lines up.
	 */
	let {
		src,
		full,
		crop = full,
		alt = '',
		lazy = true,
		children
	}: {
		src: string;
		full: Bbox;
		crop?: Bbox;
		alt?: string;
		lazy?: boolean;
		/** Drawn over the picture, in an SVG whose view box is the crop. */
		children?: Snippet;
	} = $props();

	const width = $derived(crop[2] - crop[0]);
	const height = $derived(crop[3] - crop[1]);
</script>

<div class="cut" style:aspect-ratio="{width} / {height}">
	<img
		{src}
		{alt}
		loading={lazy ? 'lazy' : undefined}
		style:width="{((full[2] - full[0]) / width) * 100}%"
		style:height="{((full[3] - full[1]) / height) * 100}%"
		style:left="{((full[0] - crop[0]) / width) * 100}%"
		style:top="{((full[1] - crop[1]) / height) * 100}%"
	/>
	{#if children}
		<svg viewBox="{crop[0]} {crop[1]} {width} {height}">{@render children()}</svg>
	{/if}
</div>

<style>
	.cut {
		position: relative;
		width: 100%;
		max-height: 100%;
		overflow: hidden;
	}

	/* Multiplied, so the white around the line work takes the color of the paper it lies on. */
	img {
		position: absolute;
		max-width: none;
		mix-blend-mode: multiply;
	}

	svg {
		position: absolute;
		inset: 0;
		width: 100%;
		height: 100%;
	}
</style>
