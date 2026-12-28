<script lang="ts">
	/**
	 * The button at the end of the top bar and the settings it opens. The site follows the device
	 * until a theme is chosen. A choice is kept in this browser, and app.html applies it before the
	 * page is drawn.
	 */
	import { Button } from '#lib/components/ui/button/index.ts';
	import * as Dialog from '#lib/components/ui/dialog/index.ts';
	import { Separator } from '#lib/components/ui/separator/index.ts';
	import { Switch } from '#lib/components/ui/switch/index.ts';
	import * as Tabs from '#lib/components/ui/tabs/index.ts';
	import * as ToggleGroup from '#lib/components/ui/toggle-group/index.ts';
	import Bell from '@lucide/svelte/icons/bell';
	import Bot from '@lucide/svelte/icons/bot';
	import Check from '@lucide/svelte/icons/check';
	import ChevronRight from '@lucide/svelte/icons/chevron-right';
	import CircleUser from '@lucide/svelte/icons/circle-user';
	import Copy from '@lucide/svelte/icons/copy';
	import CreditCard from '@lucide/svelte/icons/credit-card';
	import Database from '@lucide/svelte/icons/database';
	import KeyRound from '@lucide/svelte/icons/key-round';
	import Monitor from '@lucide/svelte/icons/monitor';
	import Moon from '@lucide/svelte/icons/moon';
	import Palette from '@lucide/svelte/icons/palette';
	import Sun from '@lucide/svelte/icons/sun';
	import User from '@lucide/svelte/icons/user';
	import Users from '@lucide/svelte/icons/users';
	import { resolve } from '$app/paths';
	import { plural } from '#lib/text.ts';
	import { jobs } from '#lib/state/jobs.svelte.ts';
	import { forgetRecents, loadRecents, recents } from '#lib/state/recents.svelte.ts';

	let { mcpUrl }: { mcpUrl: string | null } = $props();

	type Theme = 'light' | 'dark';
	const KEY = 'foldout:theme';
	const themes = [
		{ value: 'system', label: 'System', icon: Monitor },
		{ value: 'light', label: 'Light', icon: Sun },
		{ value: 'dark', label: 'Dark', icon: Moon }
	];
	const sections = [
		{ value: 'appearance', label: 'Appearance', icon: Palette },
		{ value: 'agents', label: 'Agents', icon: Bot },
		{ value: 'data', label: 'Data', icon: Database }
	];
	const later = [
		{ value: 'account', label: 'Account', icon: User },
		{ value: 'members', label: 'Members', icon: Users },
		{ value: 'notifications', label: 'Notifications', icon: Bell },
		{ value: 'keys', label: 'API keys', icon: KeyRound },
		{ value: 'billing', label: 'Billing', icon: CreditCard }
	];

	const tab =
		'h-8 flex-none justify-start gap-2 px-2 data-active:bg-foreground/8! data-active:text-foreground after:hidden max-sm:w-auto!';
	const pane = 'min-h-0 flex-1 overflow-y-auto px-5 pt-4 pb-5 text-sm font-medium';
	const heading = 'mb-1 pr-8 text-lg font-semibold';
	const row =
		'flex min-h-13 items-center justify-between gap-4 border-b border-border py-2 no-underline last:border-b-0';
	const count = 'block text-xs font-normal text-muted-foreground';

	let open = $state(false);
	let section = $state('appearance');
	let chosen = $state<Theme>();
	let copied = $state(false);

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
	$effect(loadRecents);

	function choose(value: string) {
		// The group lets its one pressed button be released. A theme is always chosen.
		if (!value) return;
		const theme = known(value);
		apply(theme);
		try {
			if (theme) localStorage.setItem(KEY, theme);
			else localStorage.removeItem(KEY);
		} catch {
			// Storage can be switched off. The choice then lasts until the page is loaded again.
		}
	}

	/** A choice made in another tab. */
	function elsewhere(event: StorageEvent) {
		if (event.key === KEY || event.key === null) apply(known(event.newValue));
	}

	async function copy() {
		if (!mcpUrl) return;
		try {
			await navigator.clipboard.writeText(mcpUrl);
			copied = true;
			setTimeout(() => (copied = false), 2000);
		} catch {
			// The address stays on the page to be selected by hand.
		}
	}
</script>

<svelte:window onstorage={elsewhere} />

<Dialog.Root bind:open>
	<Dialog.Trigger>
		{#snippet child({ props })}
			<Button
				{...props}
				variant="outline"
				size="icon-lg"
				class="rounded-full bg-secondary text-muted-foreground"
				aria-label="Settings"
				title="Settings"
			>
				<CircleUser class="size-5" />
			</Button>
		{/snippet}
	</Dialog.Trigger>
	<Dialog.Content class="h-[min(31rem,calc(100dvh-2rem))] grid-rows-[minmax(0,1fr)] gap-0 overflow-hidden p-0 sm:max-w-2xl">
		<Tabs.Root bind:value={section} orientation="vertical" class="flex min-h-0 gap-0 self-stretch max-sm:flex-col">
			<div class="flex shrink-0 flex-col border-border bg-sidebar p-3 max-sm:border-b sm:w-48 sm:border-r">
				<Dialog.Title class="px-2 pt-1 pb-3 text-base font-semibold max-sm:pb-2">Settings</Dialog.Title>
				<Tabs.List
					variant="line"
					aria-label="Settings"
					class="w-full items-stretch justify-start gap-0.5 p-0 max-sm:flex-row! max-sm:overflow-x-auto"
				>
					{#each sections as { value, label, icon: Icon } (value)}
						<Tabs.Trigger {value} class={tab}><Icon />{label}</Tabs.Trigger>
					{/each}
					<Separator class="my-2 max-sm:hidden" />
					{#each later as { value, label, icon: Icon } (value)}
						<Tabs.Trigger {value} disabled class="{tab} max-sm:hidden"><Icon />{label}</Tabs.Trigger>
					{/each}
				</Tabs.List>
			</div>

			<Tabs.Content value="appearance" class={pane}>
				<h3 class={heading}>Appearance</h3>
				<div class={row}>
					<span>Theme</span>
					<ToggleGroup.Root
						type="single"
						variant="outline"
						size="sm"
						value={chosen ?? 'system'}
						onValueChange={choose}
						aria-label="Theme"
					>
						{#each themes as { value, label, icon: Icon } (value)}
							<ToggleGroup.Item {value} class="gap-1.5 px-2.5 aria-pressed:bg-foreground/8! data-[state=on]:bg-foreground/8!"><Icon />{label}</ToggleGroup.Item>
						{/each}
					</ToggleGroup.Root>
				</div>
				<div class={row}>
					<span id="settings-compact">Compact tables</span>
					<Switch disabled aria-labelledby="settings-compact" />
				</div>
				<div class={row}>
					<span id="settings-motion">Reduce motion</span>
					<Switch disabled aria-labelledby="settings-motion" />
				</div>
				<div class={row}>
					<span>Language</span>
					<Button variant="outline" size="sm" disabled>English</Button>
				</div>
			</Tabs.Content>

			<Tabs.Content value="agents" class={pane}>
				<h3 class={heading}>Agents</h3>
				{#if mcpUrl}
					<div class="flex flex-col gap-2 border-b border-border py-3">
						<span>MCP server address</span>
						<div class="flex items-center gap-2">
							<code class="min-w-0 flex-1 truncate rounded-md bg-muted px-3 py-1.5 font-mono text-xs font-normal">
								{mcpUrl}
							</code>
							<Button variant="outline" size="sm" onclick={copy}>
								{#if copied}<Check />Copied{:else}<Copy />Copy{/if}
							</Button>
						</div>
					</div>
				{/if}
				<a class="{row} hover:text-foreground" href={resolve('/agents')} onclick={() => (open = false)}>
					<span>Agent connection</span>
					<ChevronRight class="size-4 text-muted-foreground" />
				</a>
				<div class={row}>
					<span id="settings-signin">Require sign-in</span>
					<Switch disabled aria-labelledby="settings-signin" />
				</div>
				<div class={row}>
					<span>Access keys</span>
					<Button variant="outline" size="sm" disabled>Create key</Button>
				</div>
			</Tabs.Content>

			<Tabs.Content value="data" class={pane}>
				<h3 class={heading}>Data</h3>
				<div class={row}>
					<span>
						Recent history
						<small class={count}>{plural(recents.list.length, 'item')}</small>
					</span>
					<Button
						variant="outline"
						size="sm"
						disabled={recents.list.length === 0}
						onclick={forgetRecents}
					>
						Clear
					</Button>
				</div>
				<a class="{row} hover:text-foreground" href={resolve('/jobs')} onclick={() => (open = false)}>
					<span>
						Jobs
						<small class={count}>{plural(jobs.list.length, 'job')}</small>
					</span>
					<ChevronRight class="size-4 text-muted-foreground" />
				</a>
				<div class={row}>
					<span>Export</span>
					<Button variant="outline" size="sm" disabled>Download</Button>
				</div>
				<div class={row}>
					<span id="settings-sync">Sync across devices</span>
					<Switch disabled aria-labelledby="settings-sync" />
				</div>
			</Tabs.Content>
		</Tabs.Root>
	</Dialog.Content>
</Dialog.Root>
