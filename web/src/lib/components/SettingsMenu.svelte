<script lang="ts">
	/**
	 * The button at the end of the top bar and the panel it opens: the theme, and the way to the
	 * agent connection. The site follows the device until a theme is chosen. A choice is kept in
	 * this browser, and app.html applies it before the page is drawn.
	 */
	import { resolve } from '$app/paths';

	type Theme = 'light' | 'dark';
	const KEY = 'foldout:theme';
	const choices: { value: Theme | undefined; label: string }[] = [
		{ value: undefined, label: 'System' },
		{ value: 'light', label: 'Light' },
		{ value: 'dark', label: 'Dark' }
	];

	let dialog = $state<HTMLDialogElement>();
	let chosen = $state<Theme>();

	const known = (value: string | null | undefined): Theme | undefined =>
		value === 'light' || value === 'dark' ? value : undefined;

	function apply(value: Theme | undefined) {
		chosen = value;
		if (value) document.documentElement.dataset.theme = value;
		else delete document.documentElement.dataset.theme;
	}

	$effect(() => {
		chosen = known(document.documentElement.dataset.theme);
	});

	function choose(value: Theme | undefined) {
		apply(value);
		try {
			if (value) localStorage.setItem(KEY, value);
			else localStorage.removeItem(KEY);
		} catch {
			// Storage can be switched off. The choice then lasts until the page is loaded again.
		}
	}

	/** A choice made in another tab. */
	function elsewhere(event: StorageEvent) {
		if (event.key === KEY || event.key === null) apply(known(event.newValue));
	}
</script>

<svelte:window onstorage={elsewhere} />

<button
	class="open"
	type="button"
	aria-label="Settings"
	title="Settings"
	aria-haspopup="dialog"
	onclick={() => dialog?.showModal()}
>
	<svg viewBox="0 0 24 24" width="20" height="20" aria-hidden="true">
		<circle cx="12" cy="9" r="3.5" />
		<path d="M5 19.5c1.2-3 3.8-4.5 7-4.5s5.8 1.5 7 4.5" />
	</svg>
</button>

<dialog
	bind:this={dialog}
	aria-labelledby="settings-title"
	onclick={(event) => {
		if (event.target === dialog) dialog?.close();
	}}
>
	<header>
		<h2 id="settings-title">Settings</h2>
		<button class="close" type="button" aria-label="Close" onclick={() => dialog?.close()}>
			<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
				<path d="M3.5 3.5l9 9M12.5 3.5l-9 9" />
			</svg>
		</button>
	</header>

	<fieldset>
		<legend>Theme</legend>
		<div class="themes">
			{#each choices as { value, label } (label)}
				<label>
					<input
						type="radio"
						name="theme"
						checked={chosen === value}
						onchange={() => choose(value)}
					/>
					<span>{label}</span>
				</label>
			{/each}
		</div>
	</fieldset>

	<a class="row" href={resolve('/agents')} onclick={() => dialog?.close()}>
		<span>
			<strong>Agent connection</strong>
			<span class="muted small">Connect Claude or another MCP client</span>
		</span>
		<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
			<path d="M6 3.5 10.5 8 6 12.5" />
		</svg>
	</a>
</dialog>

<style>
	svg {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
		stroke-linecap: round;
		stroke-linejoin: round;
	}

	.open {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--fo-size-control);
		height: var(--fo-size-control);
		padding: 0;
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		border-radius: var(--fo-radius-pill);
		background: var(--fo-color-sunken);
		color: var(--fo-color-muted);
		cursor: pointer;
	}

	.open:hover {
		border-color: var(--fo-color-frame);
		color: var(--fo-color-ink);
	}

	dialog {
		position: fixed;
		inset: calc(var(--fo-size-bar) + var(--fo-space-2)) var(--gutter) auto auto;
		width: min(22rem, calc(100vw - 2 * var(--gutter)));
		margin: 0;
		padding: var(--fo-space-4);
		border: var(--fo-border-width-hairline) solid var(--fo-color-edge);
		border-radius: var(--fo-radius-lg);
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		box-shadow: 0 12px 32px rgb(0 0 0 / 0.18);
	}

	dialog::backdrop {
		background: rgb(0 0 0 / 0.25);
	}

	header {
		display: flex;
		align-items: center;
		justify-content: space-between;
		margin-bottom: var(--fo-space-4);
	}

	h2 {
		margin: 0;
		font-size: var(--fo-font-size-lg);
	}

	.close {
		display: grid;
		place-items: center;
		width: 2rem;
		height: 2rem;
		padding: 0;
		border: 0;
		border-radius: var(--fo-radius-md);
		background: none;
		color: var(--fo-color-muted);
		cursor: pointer;
	}

	.close:hover {
		background: var(--fo-color-sunken);
		color: var(--fo-color-ink);
	}

	fieldset {
		margin: 0 0 var(--fo-space-4);
		padding: 0;
		border: 0;
	}

	legend {
		margin-bottom: var(--fo-space-2);
		padding: 0;
		color: var(--fo-color-muted);
		font-size: var(--fo-font-size-sm);
		font-weight: var(--fo-font-weight-medium);
	}

	.themes {
		display: grid;
		grid-template-columns: repeat(3, 1fr);
		gap: 0.125rem;
		padding: 0.1875rem;
		border-radius: var(--fo-radius-md);
		background: var(--fo-color-sunken);
	}

	.themes input {
		position: absolute;
		opacity: 0;
	}

	.themes span {
		display: block;
		padding: var(--fo-space-2) 0;
		border-radius: calc(var(--fo-radius-md) - 2px);
		color: var(--fo-color-muted);
		font-weight: var(--fo-font-weight-medium);
		text-align: center;
		cursor: pointer;
	}

	.themes input:checked + span {
		background: var(--fo-color-surface);
		color: var(--fo-color-ink);
		box-shadow: 0 1px 2px rgb(0 0 0 / 0.12);
	}

	.themes input:focus-visible + span {
		outline: 2px solid var(--fo-color-focus);
		outline-offset: 1px;
	}

	.row {
		display: flex;
		align-items: center;
		justify-content: space-between;
		gap: var(--fo-space-3);
		margin: 0 calc(-1 * var(--fo-space-2));
		padding: var(--fo-space-3) var(--fo-space-2);
		border-top: var(--fo-border-width-hairline) solid var(--fo-color-rule-soft);
		border-radius: 0 0 var(--fo-radius-md) var(--fo-radius-md);
		text-decoration: none;
	}

	.row:hover {
		background: var(--fo-color-sunken);
	}

	.row span span {
		display: block;
	}

	.row svg {
		flex: none;
		color: var(--fo-color-muted);
	}
</style>
