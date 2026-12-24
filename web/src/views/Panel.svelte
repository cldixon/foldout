<script lang="ts">
	import type { Snippet } from 'svelte';
	import { host, openLink, toggleFullscreen } from './host.svelte.ts';

	/** The frame of a view: a heading, what it shows, and at most one thing to do with it. */
	let {
		eyebrow,
		title,
		url,
		tools,
		children,
		action
	}: {
		eyebrow: string;
		title: string;
		url: string | null;
		/** Controls beside the heading. */
		tools?: Snippet;
		children: Snippet;
		action?: Snippet;
	} = $props();
</script>

<section class={{ fullscreen: host.fullscreen }}>
	<header>
		<div class="name">
			<p class="eyebrow">{eyebrow}</p>
			<h1>{title}</h1>
		</div>
		{@render tools?.()}
	</header>
	<div class="body">{@render children()}</div>
	<footer>
		<div class="ways">
			{#if host.can.fullscreen && !host.fullscreen}
				<button class="quiet" onclick={toggleFullscreen}>Full screen</button>
			{/if}
			{#if url && host.can.links}
				<button class="quiet" onclick={() => openLink(url)}>Open in Foldout</button>
			{/if}
		</div>
		{@render action?.()}
	</footer>
</section>

<style>
	section {
		display: flex;
		flex-direction: column;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
	}

	/* The chat scrolls a view that is in line. In full screen the view fills the window instead. */
	section.fullscreen {
		height: 100%;
	}

	.fullscreen .body {
		flex: 1;
		min-height: 0;
		overflow: auto;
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
		border-bottom: var(--fo-border-width-hairline) solid var(--fo-color-edge);
	}

	footer {
		min-height: 3.25rem;
		padding-block: var(--fo-space-2);
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	.name {
		flex: 1 1 14rem;
		min-width: 0;
	}

	.eyebrow {
		margin: 0;
	}

	h1 {
		margin: 0;
		font-size: var(--fo-font-size-lg);
	}

	.ways {
		display: flex;
		gap: var(--fo-space-3);
		margin-left: calc(-1 * var(--fo-space-1));
	}
</style>
