<script lang="ts">
	import { page } from '$app/state';
	import ManualHeader from '#lib/components/ManualHeader.svelte';
	import type { ManualTab } from '#lib/manual.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/** The tab is the folder after the manual's own: /manuals/[id]/figures/... is "figures". */
	const active = $derived((page.route.id?.split('/')[3] ?? 'overview') as ManualTab);
</script>

<ManualHeader manual={data.manual} {active} />

{@render children()}
