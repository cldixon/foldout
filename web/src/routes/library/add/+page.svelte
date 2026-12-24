<script lang="ts">
	import { resolve } from '$app/paths';
</script>

<svelte:head><title>Add a manual · Foldout</title></svelte:head>

<div class="page narrow">
	<p class="small"><a href={resolve('/library')}>Library</a></p>
	<h1>Add a manual</h1>

	<div class="drop planned" aria-disabled="true">
		<p><strong>Upload is not built yet.</strong></p>
		<p>
			This is where you will drop a PDF. Today the manuals in this library are read offline by the
			parsing pipeline and loaded by the people who run it.
		</p>
	</div>

	<h2>What will happen to a manual you add</h2>
	<ol class="steps">
		<li>
			<strong>Upload.</strong> You give Foldout the PDF and say whether it is yours alone or may be
			shown to others. The file is kept as the source that everything else points back to.
		</li>
		<li>
			<strong>Read.</strong> The parser turns the pages into sections, paragraphs, warnings, tables,
			figures, callouts and parts-list rows. Each one remembers the page and the place it came from.
		</li>
		<li>
			<strong>Check.</strong> Rules test the result: every callout has a part, steps run in order,
			references lead somewhere. What fails is listed for a person to look at.
		</li>
		<li>
			<strong>Open.</strong> The manual joins your library as live content: searchable, linkable, and
			open to the agents you connect. The PDF stays one click away from anything read out of it.
		</li>
	</ol>

	<p class="muted small">
		A new revision of a manual you already have will go through the same steps and be compared with
		the one before.
	</p>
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

	.steps {
		padding-left: var(--fo-space-5);
	}

	.steps li {
		margin-bottom: var(--fo-space-3);
	}
</style>
