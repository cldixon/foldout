import { colorNames, themes, type ColorName, type ThemeName } from './color.ts';
import { scale, type ScaleGroup } from './scale.ts';

/** Every custom property starts with this, so the tokens can share a page with other styles. */
export const prefix = 'fo';

const kebab = (name: string) => name.replace(/[A-Z]/g, (letter) => `-${letter.toLowerCase()}`);

/** The name of the custom property for a token, such as `--fo-color-rule-soft`. */
export const propertyName = (group: string, name: string | number) =>
	`--${prefix}-${kebab(group)}-${kebab(String(name))}`;

type Vars<T> = { readonly [K in keyof T]: string };

const varsOf = <T extends object>(group: string, tokens: T): Vars<T> =>
	Object.fromEntries(
		Object.keys(tokens).map((name) => [name, `var(${propertyName(group, name)})`])
	) as Vars<T>;

/**
 * Each token as a `var(...)` reference, for a style written in TypeScript or in a template.
 * `vars.color.rule` is `var(--fo-color-rule)`, which follows the theme of the page.
 */
export const vars = {
	color: Object.fromEntries(
		colorNames.map((name) => [name, `var(${propertyName('color', name)})`])
	) as Readonly<Record<ColorName, string>>,
	...(Object.fromEntries(
		(Object.keys(scale) as ScaleGroup[]).map((group) => [group, varsOf(group, scale[group])])
	) as { readonly [G in ScaleGroup]: Vars<(typeof scale)[G]> })
} as const;

const declarations = (pairs: Array<[string, string]>, indent = '\t') =>
	pairs.map(([property, value]) => `${indent}${property}: ${value};`).join('\n');

const colorsFor = (theme: ThemeName): Array<[string, string]> =>
	colorNames.map((name) => [propertyName('color', name), themes[theme][name]]);

/**
 * The stylesheet that defines every token as a custom property.
 *
 * Colors follow the reader's system setting. Put `data-theme="light"` or `data-theme="dark"`
 * on any element, usually `<html>`, to fix the theme for it and what is inside it.
 */
export function toCss(): string {
	const adaptive: Array<[string, string]> = colorNames.map((name) => [
		propertyName('color', name),
		`light-dark(${themes.light[name]}, ${themes.dark[name]})`
	]);
	const fixed: Array<[string, string]> = (Object.keys(scale) as ScaleGroup[]).flatMap((group) =>
		Object.entries(scale[group]).map(([name, value]): [string, string] => [
			propertyName(group, name),
			value
		])
	);

	return [
		'/* Made by scripts/build.ts from the tokens in src. Change those, then run `bun run build`. */',
		'',
		`:root {\n\tcolor-scheme: light dark;\n${declarations(adaptive)}\n\n${declarations(fixed)}\n}`,
		'',
		'/* For a browser without light-dark(): the light theme, then the dark one if the system asks. */',
		`@supports not (color: light-dark(#000, #fff)) {\n\t:root {\n${declarations(colorsFor('light'), '\t\t')}\n\t}\n\n\t@media (prefers-color-scheme: dark) {\n\t\t:root {\n${declarations(colorsFor('dark'), '\t\t\t')}\n\t\t}\n\t}\n}`,
		'',
		`[data-theme='light'] {\n\tcolor-scheme: light;\n${declarations(colorsFor('light'))}\n}`,
		'',
		`[data-theme='dark'] {\n\tcolor-scheme: dark;\n${declarations(colorsFor('dark'))}\n}`,
		''
	].join('\n');
}
