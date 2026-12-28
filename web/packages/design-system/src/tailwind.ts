import { colorNames, type ColorName } from './color.ts';
import { propertyName } from './css.ts';

/**
 * The roles that Tailwind components in the shadcn style name their colors by, and the token each
 * one takes its value from. A component that asks for `bg-primary` gets the `action` color, in the
 * theme of the page.
 */
export const roles = {
	background: 'ground',
	foreground: 'ink',
	card: 'surface',
	'card-foreground': 'ink',
	popover: 'surface',
	'popover-foreground': 'ink',
	primary: 'action',
	'primary-foreground': 'onAction',
	secondary: 'sunken',
	'secondary-foreground': 'ink',
	muted: 'sunken',
	'muted-foreground': 'muted',
	accent: 'sunken',
	'accent-foreground': 'ink',
	destructive: 'danger',
	border: 'ruleSoft',
	input: 'edge',
	ring: 'focus',
	sidebar: 'band',
	'sidebar-foreground': 'ink',
	'sidebar-primary': 'action',
	'sidebar-primary-foreground': 'onAction',
	'sidebar-accent': 'sunken',
	'sidebar-accent-foreground': 'ink',
	'sidebar-border': 'ruleSoft',
	'sidebar-ring': 'focus'
} as const satisfies Record<string, ColorName>;

export type Role = keyof typeof roles;

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);
const token = (group: string, name: string) => `var(${propertyName(group, name)})`;

/**
 * The Tailwind theme: every role above, every color token under its own name where no role has
 * taken it, the corners and the two type families. It only points at the custom properties of
 * tokens.css, so it follows the theme and needs that file on the page.
 */
export function toTailwindTheme(): string {
	const taken = new Set<string>(Object.keys(roles));
	const lines: Array<[string, string]> = [
		...Object.entries(roles).map(([role, color]): [string, string] => [
			`--color-${role}`,
			token('color', color)
		]),
		...colorNames
			.filter((name) => !taken.has(kebab(name)))
			.map((name): [string, string] => [`--color-${kebab(name)}`, token('color', name)]),
		['--radius-sm', token('radius', 'sm')],
		['--radius-md', token('radius', 'md')],
		['--radius-lg', token('radius', 'lg')],
		['--radius-xl', token('radius', 'lg')],
		['--shadow-xs', token('shadow', 'control')],
		['--shadow-sm', token('shadow', 'control')],
		['--shadow-md', token('shadow', 'panel')],
		['--shadow-lg', token('shadow', 'overlay')],
		['--font-sans', token('font', 'sans')],
		['--font-mono', token('font', 'mono')]
	];
	return [
		'/* Made by scripts/build.ts from src/tailwind.ts. Change that, then run `bun run build`. */',
		'',
		`@theme inline {\n${lines.map(([property, value]) => `\t${property}: ${value};`).join('\n')}\n}`,
		''
	].join('\n');
}
