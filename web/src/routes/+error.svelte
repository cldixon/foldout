<script lang="ts">
	import { resolve } from '$app/paths';
	import { page } from '$app/state';
</script>

<svelte:head><title>{page.status} · Foldout</title></svelte:head>

<h1>{page.status === 404 ? 'Page not found' : 'Something went wrong'}</h1>
{#if page.status !== 404}<p>{page.error?.message}</p>{/if}
<p><a href={resolve('/')}>Go to the library</a></p>
