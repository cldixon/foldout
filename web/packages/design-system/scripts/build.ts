// Writes tokens.css and theme.css from the tokens in src. The files are committed, so the web app and
// anything else can use the tokens with no build step, and a test fails when they fall behind.
import { toCss } from '../src/css.ts';
import { toTailwindTheme } from '../src/tailwind.ts';

for (const [file, css] of [
	['tokens.css', toCss()],
	['theme.css', toTailwindTheme()]
] as const) {
	const target = new URL(`../${file}`, import.meta.url);
	await Bun.write(target, css);
	console.log(`Wrote ${target.pathname}`);
}
