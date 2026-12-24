<script lang="ts">
	import { page } from '$app/state';

	/** Copies an address of this site. `href` is a path, and without one it is the open page. */
	let {
		href,
		label = 'Copy link',
		class: className = 'quiet'
	}: { href?: string; label?: string; class?: string } = $props();

	let state = $state<'idle' | 'copied' | 'failed'>('idle');

	async function copy() {
		const url = new URL(href ?? page.url.href, page.url.origin).href;
		try {
			await navigator.clipboard.writeText(url);
			state = 'copied';
		} catch {
			state = 'failed';
		}
		setTimeout(() => (state = 'idle'), 2000);
	}
</script>

<button type="button" class={className} onclick={copy}>
	<span aria-live="polite">
		{state === 'copied' ? 'Link copied' : state === 'failed' ? 'Could not copy' : label}
	</span>
</button>
