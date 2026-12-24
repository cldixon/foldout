<script lang="ts">
	import { page } from '$app/state';
	import ManualHeader from '#lib/components/ManualHeader.svelte';
	import type { ManualTab } from '#lib/manual.ts';
	import type { LayoutProps } from './$types';

	let { data, children }: LayoutProps = $props();

	/** The tab is the folder after the manual's own: /manuals/[id]/figures/... is "figures". */
	const TABS: Record<string, ManualTab> = {
		read: 'read',
		notices: 'read',
		tables: 'read',
		figures: 'figures',
		parts: 'parts',
		schedule: 'schedule',
		details: 'details',
		source: 'details'
	};
	const folder = $derived(page.route.id?.split('/')[3]);
	const active = $derived(folder ? TABS[folder] : 'cover');
</script>

<ManualHeader manual={data.manual} {active} schedule={data.schedule.length > 0} />

{@render children()}
