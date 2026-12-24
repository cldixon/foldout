<script lang="ts">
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
	<p class="eyebrow">Agents</p>
	<h1>Your agents can read this library</h1>
	<p class="lead">
		Foldout is an MCP server as well as a site. An agent such as Claude can search the same
		{plural(data.manuals.length, 'manual')} you see here, read a section with the warnings that govern
		it, look at a drawing and look up a part, and it cites the manual, revision and page for what it
		tells you.
	</p>

	<section aria-labelledby="connect">
		<h2 id="connect">Connect</h2>
		{#if url}
			<div class="card">
				<p class="eyebrow">MCP server address</p>
				<p class="copy">
					<code class="mono">{url}</code>
					<CopyLink class="field" href={url} label="Copy address" />
				</p>
				<p class="muted small">
					Streamable HTTP. Read-only, with no sign-in: it serves what this open library shows, and
					nothing else.
				</p>
			</div>

			<h3>Claude</h3>
			<p>
				In Claude's settings, open Connectors, add a custom connector and paste the address above.
				The library's tools are then there in any chat.
			</p>

			<h3>Claude Code</h3>
			<p class="copy">
				<code class="mono">{command}</code>
				<CopyLink class="field" href={command} label="Copy command" />
			</p>

			<h3>Anything else that speaks MCP</h3>
			<p>Give it the address above as a remote server over HTTP. No key is needed.</p>
		{:else}
			<p class="planned">
				<strong>The server's public address is not set for this site.</strong> The MCP server runs
				with the API at <span class="mono">/mcp</span>. Whoever runs this site can set
				<span class="mono">API_PUBLIC_URL</span> so that the address shows here.
			</p>
		{/if}
	</section>

	<section aria-labelledby="tools">
		<h2 id="tools">What an agent can do</h2>
		{#if data.live}
			<p class="muted small">
				{plural(data.tools.length, 'tool')}, as the server lists them right now.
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
				The server could not be reached just now to list its tools. It offers search, reading a
				section, seeing a figure, looking up a part and listing the manuals.
			</p>
		{/if}
	</section>

	<section aria-labelledby="ask">
		<h2 id="ask">Things to ask once connected</h2>
		<ul class="asks">
			{#each asks as ask (ask)}
				<li>{ask}</li>
			{/each}
		</ul>
		<p class="muted small">
			Answers link back here. A citation opens the passage, the drawing or the part in this site, with
			the page of the PDF one click away.
		</p>
	</section>

	<section aria-labelledby="later">
		<h2 id="later">Not built yet</h2>
		<div class="planned small">
			<p>
				<strong>Keys and private manuals.</strong> Every agent sees the open library today. With accounts,
				an agent will act for a person or a team and see what they may see.
			</p>
			<p>
				<strong>What agents read.</strong> A record of the searches and sections that agents used, by
				manual, will be shown on each manual's <em>Details</em>.
			</p>
			<p>
				<strong>Writing back.</strong> Agents can read but not change anything. Suggested corrections
				from an agent, for a person to accept, come later.
			</p>
		</div>
	</section>

	<p class="small"><a href={resolve('/library')}>See what is in the library</a></p>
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

	.card p:last-child {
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
