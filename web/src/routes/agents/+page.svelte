<script lang="ts">
	import * as Card from '#lib/components/ui/card/index.ts';
	import { resolve } from '$app/paths';
	import CopyLink from '#lib/components/CopyLink.svelte';
	import { plural } from '#lib/manual.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const url = $derived(data.mcpUrl);
	const command = $derived(`claude mcp add --transport http foldout ${url}`);
	const asks = [
		'Which toggle switches are on the generator control box, and what are their stock numbers?',
		'What has to be checked on a standby diesel engine every week?',
		'Show me figure 5 sheet 3 and tell me what callout 14 is.',
		'Where is part MS24524-22 used?'
	];
</script>

<svelte:head><title>Agents · Foldout</title></svelte:head>

<div class="page narrow">
	<h1>Agents</h1>
	<p class="lead">
		Connect Claude or another MCP client to search {plural(data.manuals.length, 'manual')}, read
		sections with their warnings, view drawings and look up parts. Answers cite the manual, revision
		and page.
	</p>

	<section aria-labelledby="connect">
		<h2 id="connect">Connect</h2>
		{#if url}
			<Card.Root class="card">
				<p class="eyebrow">MCP server address</p>
				<p class="copy">
					<code class="mono">{url}</code>
					<CopyLink class="field" href={url} label="Copy address" />
				</p>
				<p class="muted small">
					Streamable HTTP · Read-only · No sign-in
				</p>
			</Card.Root>

			<h3>Claude</h3>
			<p>
				In Claude's settings, open Connectors, add a custom connector and paste the address.
			</p>

			<h3>Claude Code</h3>
			<p class="copy">
				<code class="mono">{command}</code>
				<CopyLink class="field" href={command} label="Copy command" />
			</p>

			<h3>Other MCP clients</h3>
			<p>Add the address as a remote HTTP server. No key is needed.</p>
		{:else}
			<p class="planned">
				<strong>The server address is not set.</strong> Set
				<span class="mono">API_PUBLIC_URL</span> to show it here.
			</p>
		{/if}
	</section>

	<section aria-labelledby="tools">
		<h2 id="tools">Tools</h2>
		{#if data.live}
			<p class="muted small">
				{plural(data.tools.length, 'tool')}
			</p>
			<dl class="tools">
				{#each data.tools as tool (tool.name)}
					<div>
						<dt>
							{tool.title}
							<code class="mono muted">{tool.name}</code>
						</dt>
						<dd>{tool.description}</dd>
					</div>
				{/each}
			</dl>
		{:else}
			<p class="planned">
				The tools could not be loaded. Try again in a moment.
			</p>
		{/if}
	</section>

	<section aria-labelledby="ask">
		<h2 id="ask">Example questions</h2>
		<ul class="asks">
			{#each asks as ask (ask)}
				<li>{ask}</li>
			{/each}
		</ul>
	</section>

	<p class="small"><a href={resolve('/library')}>Browse the library</a></p>
</div>

<style>
	.narrow {
		max-width: 46rem;
	}

	.lead {
		font-size: var(--fo-font-size-lg);
	}

	.copy {
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		gap: var(--fo-space-2) var(--fo-space-3);
	}

	.copy code {
		flex: 1 1 16rem;
		padding: var(--fo-space-2) var(--fo-space-3);
		background: var(--fo-color-sunken);
		overflow-wrap: anywhere;
	}

	section :global(.card p:last-child) {
		margin-bottom: 0;
	}

	.tools {
		margin: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		background: var(--fo-color-surface);
	}

	.tools > div {
		padding: var(--fo-space-3) var(--fo-space-4);
	}

	.tools > div + div {
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule);
	}

	dt {
		font-weight: var(--fo-font-weight-semibold);
	}

	dt code {
		margin-left: var(--fo-space-2);
		font-weight: var(--fo-font-weight-regular);
		font-size: var(--fo-font-size-sm);
	}

	dd {
		margin: 0.125rem 0 0;
		font-size: var(--fo-font-size-md);
	}

	.asks {
		padding-left: var(--fo-space-5);
	}

	.asks li {
		margin-bottom: var(--fo-space-1);
	}
</style>
