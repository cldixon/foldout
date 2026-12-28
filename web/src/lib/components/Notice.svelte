<script lang="ts">
	import { noticeText, SEVERITY } from '#lib/reader.ts';

	/** A danger, warning, caution or note. It comes before the steps that it governs. */
	let { severity, text }: { severity: string; text: string } = $props();
</script>

<div class="notice" data-severity={severity} role="note">
	<strong class="label">{SEVERITY[severity] ?? severity}</strong>
	<p>{noticeText(text, severity)}</p>
</div>

<style>
	.notice {
		padding: var(--fo-space-3) var(--fo-space-4);
		border: var(--fo-border-width-hairline) solid var(--fo-color-rule);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-sunken);
		text-align: left;
		font-weight: var(--fo-font-weight-regular);
	}

	.label {
		display: block;
		font-size: var(--fo-font-size-label);
		font-weight: var(--fo-font-weight-semibold);
		letter-spacing: var(--fo-letter-spacing-label);
		text-transform: uppercase;
	}

	p {
		margin: 0.125rem 0 0;
		overflow-wrap: anywhere;
	}

	[data-severity='danger'],
	[data-severity='warning'] {
		border-color: var(--fo-color-danger);
		background: var(--fo-color-danger-soft);
	}

	:is([data-severity='danger'], [data-severity='warning']) .label {
		color: var(--fo-color-danger);
	}

	[data-severity='caution'] {
		border-color: var(--fo-color-caution);
		background: var(--fo-color-caution-soft);
	}

	[data-severity='caution'] .label {
		color: var(--fo-color-caution);
	}
</style>
