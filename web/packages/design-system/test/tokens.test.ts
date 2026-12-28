import { expect, test } from 'bun:test';
import {
	colorNames,
	colorUse,
	contrast,
	propertyName,
	roles,
	scale,
	textPairs,
	themes,
	toCss,
	toTailwindTheme,
	vars
} from '../src/index.ts';

test('both themes give every color as a six digit hex value', () => {
	for (const theme of Object.values(themes)) {
		expect(Object.keys(theme).sort()).toEqual([...colorNames].sort());
		for (const value of Object.values(theme)) expect(value).toMatch(/^#[0-9a-f]{6}$/);
	}
	expect(Object.keys(colorUse).sort()).toEqual([...colorNames].sort());
});

test('text is readable on the backgrounds it is used on, in both themes', () => {
	const failures: string[] = [];
	for (const [name, theme] of Object.entries(themes)) {
		for (const [text, background] of textPairs) {
			const ratio = contrast(theme[text], theme[background]);
			if (ratio < 4.5) failures.push(`${name}: ${text} on ${background} is ${ratio.toFixed(2)}`);
		}
	}
	expect(failures).toEqual([]);
});

test('contrast matches the known ends of the scale', () => {
	expect(contrast('#000000', '#ffffff')).toBeCloseTo(21, 5);
	expect(contrast('#777777', '#777777')).toBe(1);
});

test('custom properties are named by group and token', () => {
	expect(propertyName('color', 'ruleSoft')).toBe('--fo-color-rule-soft');
	expect(propertyName('space', 4)).toBe('--fo-space-4');
	expect(vars.color.ruleSoft).toBe('var(--fo-color-rule-soft)');
	expect(vars.fontSize.body).toBe('var(--fo-font-size-body)');
	expect(vars.space[4]).toBe('var(--fo-space-4)');
});

test('the stylesheet defines every token that vars refers to', () => {
	const css = toCss();
	const referenced = [vars.color, ...Object.keys(scale).map((g) => vars[g as keyof typeof scale])]
		.flatMap((group) => Object.values(group))
		.map((reference) => reference.slice(4, -1));
	expect(referenced.length).toBeGreaterThan(60);
	for (const property of referenced) expect(css).toContain(`${property}: `);
	expect(css).toContain(`--fo-color-ground: light-dark(${themes.light.ground}, ${themes.dark.ground});`);
});

test('tokens.css is up to date with the tokens', async () => {
	const committed = await Bun.file(new URL('../tokens.css', import.meta.url)).text();
	expect(committed).toBe(toCss());
});

test('theme.css is up to date, and every role takes a color that exists', async () => {
	const committed = await Bun.file(new URL('../theme.css', import.meta.url)).text();
	expect(committed).toBe(toTailwindTheme());
	for (const color of Object.values(roles)) expect(colorNames).toContain(color);
	expect(committed).toContain('--color-primary: var(--fo-color-action);');
});
