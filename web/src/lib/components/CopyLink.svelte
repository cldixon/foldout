<script lang="ts">
	import { Button } from '#lib/components/ui/button/index.ts';
	import { look } from '#lib/look.ts';
	import { page } from '$app/state';

	/** Copies an address of this site. `href` is a path, and without one it is the open page. */
	let {
		href,
		label = 'Copy link',
		class: className = 'quiet'
	}: { href?: string; label?: string; class?: string } = $props();

	const kind = $derived(look(className));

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

<Button
	variant={kind.primary ? 'default' : kind.field ? 'outline' : 'link'}
	size={kind.field ? 'lg' : 'sm'}
	class={[kind.rest, !kind.field && 'quiet']}
	onclick={copy}
>
	<span aria-live="polite">
		{state === 'copied' ? 'Link copied' : state === 'failed' ? 'Could not copy' : label}
	</span>
</Button>
