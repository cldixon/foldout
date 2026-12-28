<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Add a manual · Foldout</title></svelte:head>

<div class="page narrow">
	<p class="small"><a href={resolve('/library')}>Library</a></p>
	<h1>Add a manual</h1>

	<div class="drop planned">
		<p><strong>Uploading is not available yet</strong></p>
		<p class="muted small">Manuals are added by the people who run this library.</p>
	</div>
	<p><a class="field" href={resolve('/library')}>Back to the library</a></p>
</div>

<style>
	.narrow {
		max-width: 44rem;
	}

	.drop {
		margin: var(--fo-space-6) 0;
		padding: var(--fo-space-10) var(--fo-space-6);
		text-align: center;
	}
</style>
