<script lang="ts">
	import { Label } from '#lib/components/ui/label/index.ts';
	import * as Card from '#lib/components/ui/card/index.ts';
	import { Checkbox } from '#lib/components/ui/checkbox/index.ts';
	import { Button } from '#lib/components/ui/button/index.ts';
	import { page } from '$app/state';
	import AddToJob from '#lib/components/AddToJob.svelte';
	import Contents from '#lib/components/Contents.svelte';
	import ReaderNodes from '#lib/components/ReaderNodes.svelte';
	import { manualName, readHref } from '#lib/manual.ts';
	import { visit } from '#lib/state/recents.svelte.ts';
	import type { PageProps } from './$types';

	let { data }: PageProps = $props();

	const id = $derived(data.manual.id);
	const unit = $derived(data.units.find((u) => u.key === data.unit)!);
	const name = $derived([unit.eyebrow, unit.title].filter(Boolean).join(' '));

	let contentsOpen = $state(false);
	/** Shows every piece's source page and link, for a screen that cannot hover. */
	let pinned = $state(false);

	/** The heading that is being read, for the contents to mark. */
	let section = $state<string>();
	let article = $state<HTMLElement>();

	$effect(() => {
		void data.unit;
		section = undefined;
		if (!article) return;
		const ids = new Set(unit.sections.map((s) => s.id));
		const headings = Array.from(article.querySelectorAll<HTMLElement>('.node.heading')).filter(
			(element) => ids.has(element.id)
		);
		const update = () => {
			const passed = headings.filter((h) => h.getBoundingClientRect().top < 160);
			section = passed[passed.length - 1]?.id;
		};
		update();
		window.addEventListener('scroll', update, { passive: true });
		return () => window.removeEventListener('scroll', update);
	});

	$effect(() => {
		visit({
			href: readHref(id, data.unit),
			title: name,
			detail: manualName(data.manual),
			kind: 'section',
			manualId: id
		});
	});

	// Opening another unit closes the contents that led to it.
	$effect(() => {
		void page.url.pathname;
		contentsOpen = false;
	});
</script>

<svelte:head>
	<title>{name} · {manualName(data.manual)}</title>
</svelte:head>

<div class="reader">
	<div class="bar">
		<Button variant="outline" size="lg"
		 class="toggle"
			aria-expanded={contentsOpen}
			aria-controls="contents"
			onclick={() => (contentsOpen = !contentsOpen)}
		>
			Contents
		</Button>
		<AddToJob
			class="field"
			pin={{
				id: unit.id,
				manualId: id,
				kind: 'section',
				title: name,
				page: unit.page,
				href: readHref(id, data.unit)
			}}
		/>
		<Label class="small muted">
			<Checkbox bind:checked={pinned} />
			Show source pages and links
		</Label>
	</div>

	<nav id="contents" aria-label="Contents" class={{ open: contentsOpen }}>
		<p class="eyebrow">Contents</p>
		<Contents manualId={id} units={data.units} current={data.unit} {section} />
	</nav>

	<article bind:this={article}>
		<ReaderNodes manualId={id} unit={data.unit} nodes={data.nodes} {pinned} />

		{#if data.nodes.length <= 1}
			<p class="muted">This section has no other content.</p>
		{/if}

		<nav class="turn" aria-label="Next and previous">
			{#if data.previous}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Card.Root class="card" href={data.previous.href} rel="prev">
					<span class="eyebrow">Previous</span>
					{data.previous.label}
				</Card.Root>
			{:else}<span></span>{/if}
			{#if data.next}
				<!-- eslint-disable-next-line svelte/no-navigation-without-resolve -->
				<Card.Root class="card next" href={data.next.href} rel="next">
					<span class="eyebrow">Next</span>
					{data.next.label}
				</Card.Root>
			{/if}
		</nav>
	</article>
</div>

<style>
	/* The contents, then the text at a width that reads well, then a margin for its small actions. */
	.reader {
		display: grid;
		grid-template-columns: 17rem minmax(0, 49rem);
		grid-template-areas: 'contents bar' 'contents article';
		gap: 0 var(--fo-space-12);
		max-width: 79rem;
		margin: 0 auto;
	}

	.bar {
		grid-area: bar;
		display: flex;
		flex-wrap: wrap;
		align-items: center;
		justify-content: end;
		gap: var(--fo-space-4);
		min-height: 2rem;
		margin-bottom: var(--fo-space-2);
	}

	.bar :global(label) {
		display: none;
		align-items: center;
		gap: var(--fo-space-2);
		cursor: pointer;
	}

	.bar :global(.toggle) {
		display: none;
	}

	#contents {
		grid-area: contents;
		position: sticky;
		top: 1rem;
		align-self: start;
		max-height: calc(100vh - 2rem);
		overflow-y: auto;
		padding-right: var(--fo-space-2);
		font-size: var(--fo-font-size-md);
		line-height: 1.35;
	}

	#contents .eyebrow {
		padding-left: var(--fo-space-3);
	}

	/* The text lies on a sheet, as a page does. */
	article {
		grid-area: article;
		min-width: 0;
		padding: var(--fo-space-10);
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		border-top: var(--fo-border-width-marker) solid var(--fo-color-edge);
		background: var(--fo-color-surface);
	}

	.turn {
		display: grid;
		grid-template-columns: 1fr 1fr;
		gap: var(--fo-space-3);
		margin-top: var(--fo-space-12);
		font-size: var(--fo-font-size-md);
	}

	.turn .eyebrow {
		display: block;
	}

	.turn :global(.next) {
		text-align: right;
	}

	@media (hover: none) {
		.bar :global(label) {
			display: flex;
		}
	}

	@container main (max-width: 78rem) {
		.bar :global(label) {
			display: flex;
		}
	}

	@container main (max-width: 60rem) {
		.reader {
			grid-template-columns: minmax(0, 1fr);
			grid-template-areas: 'bar' 'contents' 'article';
			max-width: 49rem;
		}

		.bar {
			justify-content: space-between;
		}

		.bar :global(.toggle) {
			display: block;
		}

		#contents {
			display: none;
			position: static;
			max-height: 60vh;
			margin-bottom: var(--fo-space-6);
			padding: var(--fo-space-3);
			border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
			background: var(--fo-color-surface);
		}

		article {
			padding: var(--fo-space-6) var(--fo-space-4);
			margin-inline: calc(-1 * var(--fo-space-2));
		}

		#contents.open {
			display: block;
		}
	}
</style>
