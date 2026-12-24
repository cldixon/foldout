// Writes tokens.css from the tokens in src. The file is committed, so the web app and anything
// else can use the tokens with no build step, and a test fails when it falls behind.
import { toCss } from '../src/css.ts';

const target = new URL('../tokens.css', import.meta.url);
await Bun.write(target, toCss());
console.log(`Wrote ${target.pathname}`);
