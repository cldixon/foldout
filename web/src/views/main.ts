import '@foldout/design-system/tokens.css';
import { mount } from 'svelte';
import '../tailwind.css';
import '../app.css';
import inter400 from '@fontsource/inter/files/inter-latin-400-normal.woff2?inline';
import inter500 from '@fontsource/inter/files/inter-latin-500-normal.woff2?inline';
import inter600 from '@fontsource/inter/files/inter-latin-600-normal.woff2?inline';
import mono400 from '@fontsource/ibm-plex-mono/files/ibm-plex-mono-latin-400-normal.woff2?inline';
import { connect, host } from './host.svelte.ts';
import View from './View.svelte';

// A chat lets a view load fonts only from the hosts that it declared, and not from `data:`. A font
// made from bytes loads nothing.
const fonts = [
	['Inter', '400', inter400],
	['Inter', '500', inter500],
	['Inter', '600', inter600],
	['IBM Plex Mono', '400', mono400]
];
for (const [family, weight, url] of fonts) {
	const bytes = Uint8Array.from(atob(url.slice(url.indexOf(',') + 1)), (c) => c.charCodeAt(0));
	document.fonts.add(new FontFace(family, bytes, { weight }));
}

mount(View, { target: document.body });
connect().catch((error) => {
	console.error(error);
	host.failed = true;
});
