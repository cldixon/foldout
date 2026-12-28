<script lang="ts">
	import Info from '@lucide/svelte/icons/info';
	import TriangleAlert from '@lucide/svelte/icons/triangle-alert';
	import * as Alert from '#lib/components/ui/alert/index.ts';
	import { noticeText, SEVERITY } from '#lib/reader.ts';

	/** A danger, warning, caution or note. It comes before the steps that it governs. */
	let { severity, text }: { severity: string; text: string } = $props();

	const grave = $derived(severity === 'danger' || severity === 'warning');
	const tone = $derived(
		grave
			? 'border-danger bg-danger-soft [&>svg]:text-danger *:data-[slot=alert-title]:text-danger'
			: severity === 'caution'
				? 'border-caution bg-caution-soft [&>svg]:text-caution *:data-[slot=alert-title]:text-caution'
				: 'border-rule bg-sunken'
	);
</script>

<Alert.Root class="px-4 py-3 font-normal {tone}" data-severity={severity} role="note">
	{#if grave || severity === 'caution'}<TriangleAlert />{:else}<Info />{/if}
	<Alert.Title class="text-[0.6875rem] font-semibold tracking-[0.06em] uppercase">
		{SEVERITY[severity] ?? severity}
	</Alert.Title>
	<Alert.Description class="text-base text-foreground wrap-anywhere">
		{noticeText(text, severity)}
	</Alert.Description>
</Alert.Root>
