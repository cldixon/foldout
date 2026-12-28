<script lang="ts">
	import { cn, type WithElementRef } from "#lib/utils.ts";
	import type { HTMLAnchorAttributes, HTMLAttributes } from "svelte/elements";

	/** A panel. With `href` the whole panel is a link. */
	let {
		ref = $bindable(null),
		class: className,
		href,
		children,
		size = "default",
		...restProps
	}: WithElementRef<HTMLAttributes<HTMLDivElement> & HTMLAnchorAttributes, HTMLElement> & {
		size?: "default" | "sm";
	} = $props();

	const look = "group/card block rounded-lg border border-border bg-card p-4 text-card-foreground shadow-md";
</script>

{#if href}
	<a
		bind:this={ref}
		data-slot="card"
		data-size={size}
		class={cn(look, "no-underline transition-colors hover:border-input", className)}
		{href}
		{...restProps}
	>
		{@render children?.()}
	</a>
{:else}
	<div bind:this={ref} data-slot="card" data-size={size} class={cn(look, className)} {...restProps}>
		{@render children?.()}
	</div>
{/if}
