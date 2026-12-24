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
		padding: 0.625rem 0.875rem;
		border-left: 4px solid var(--muted);
		border-radius: 0 6px 6px 0;
		background: var(--sunken);
		text-align: left;
		font-weight: 400;
	}

	.label {
		display: block;
		font-size: 0.75rem;
		letter-spacing: 0.06em;
		text-transform: uppercase;
	}

	p {
		margin: 0.125rem 0 0;
		overflow-wrap: anywhere;
	}

	[data-severity='danger'],
	[data-severity='warning'] {
		border-color: var(--danger);
		background: var(--danger-soft);
	}

	:is([data-severity='danger'], [data-severity='warning']) .label {
		color: var(--danger);
	}

	[data-severity='caution'] {
		border-color: var(--caution);
		background: var(--caution-soft);
	}

	[data-severity='caution'] .label {
		color: var(--caution);
	}
</style>
