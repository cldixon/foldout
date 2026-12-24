<script lang="ts">
	import Checklist from './Checklist.svelte';
	import Figure from './Figure.svelte';
	import { host, TOOL } from './host.svelte.ts';
	import Parts from './Parts.svelte';
</script>

<!-- What a tool of the MCP server shows in a chat. -->
<main
	class={{ fullscreen: host.fullscreen }}
	style:padding="{host.insets.top}px {host.insets.right}px {host.insets.bottom}px {host.insets
		.left}px"
>
	{#if host.failed}
		<p class="message">Foldout could not show this.</p>
	{:else if host.data?.kind === 'figure'}
		<Figure first={host.data} />
	{:else if host.data?.kind === 'parts'}
		<Parts data={host.data} />
	{:else if host.data?.kind === 'checklist'}
		<Checklist data={host.data} />
	{:else}
		<div class={['waiting', TOOL]} aria-busy="true" aria-label="Loading"></div>
	{/if}
</main>

<style>
	main {
		container: view / inline-size;
		background: var(--fo-color-ground);
	}

	.fullscreen {
		height: 100dvh;
	}

	.message,
	.waiting {
		margin: 0;
		padding: var(--fo-space-4);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
	}

	/* About as tall as what is coming, so that the chat moves little. */
	.waiting {
		height: 24rem;
		background: var(--fo-color-sunken);
	}

	.waiting.show_figure {
		height: 34rem;
	}
</style>
