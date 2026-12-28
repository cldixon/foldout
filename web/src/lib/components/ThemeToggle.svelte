<script lang="ts">
	/**
	 * Switches between the light and the dark theme. The site follows the device until this is used.
	 * A choice is kept in this browser, and app.html applies it before the page is drawn. Choosing
	 * what the device already asks for drops the choice, so the site follows the device again.
	 */
	type Theme = 'light' | 'dark';
	const KEY = 'foldout:theme';

	let device = $state<Theme>();
	let chosen = $state<Theme>();
	const theme = $derived(chosen ?? device);
	const other = $derived<Theme>(theme === 'dark' ? 'light' : 'dark');
	/** The server does not know the theme, so the button only names the next one in the browser. */
	const label = $derived(theme ? `Switch to the ${other} theme` : 'Switch theme');

	const known = (value: string | null | undefined): Theme | undefined =>
		value === 'light' || value === 'dark' ? value : undefined;

	function apply(value: Theme | undefined) {
		chosen = value;
		if (value) document.documentElement.dataset.theme = value;
		else delete document.documentElement.dataset.theme;
	}

	$effect(() => {
		const dark = matchMedia('(prefers-color-scheme: dark)');
		const follow = () => (device = dark.matches ? 'dark' : 'light');
		follow();
		chosen = known(document.documentElement.dataset.theme);
		dark.addEventListener('change', follow);
		return () => dark.removeEventListener('change', follow);
	});

	function toggle() {
		const next = other === device ? undefined : other;
		apply(next);
		try {
			if (next) localStorage.setItem(KEY, next);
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

<button type="button" aria-label={label} title={label} onclick={toggle}>
	<svg viewBox="0 0 16 16" width="16" height="16" aria-hidden="true">
		<circle cx="8" cy="8" r="6.25" />
		<path d="M8 1.75a6.25 6.25 0 0 1 0 12.5z" />
	</svg>
</button>

<style>
	button {
		display: grid;
		flex: none;
		place-items: center;
		width: var(--fo-size-control);
		height: var(--fo-size-control);
		padding: 0;
		border: var(--fo-border-width-hairline) solid transparent;
		border-radius: var(--fo-radius-md);
		background: none;
		color: var(--fo-color-muted);
		cursor: pointer;
	}

	button:hover {
		border-color: var(--fo-color-frame);
		background: var(--fo-color-sunken);
	}

	circle {
		fill: none;
		stroke: currentColor;
		stroke-width: 1.5;
	}

	path {
		fill: currentColor;
	}
</style>
