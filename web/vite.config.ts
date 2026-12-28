import adapter from '@sveltejs/adapter-node';
import { sveltekit } from '@sveltejs/kit/vite';
import tailwindcss from '@tailwindcss/vite';
import { defineConfig } from 'vitest/config';

export default defineConfig({
	plugins: [
		tailwindcss(),
		sveltekit({
			compilerOptions: {
				// Force runes mode for the project, except for libraries. Can be removed in svelte 6.
				runes: ({ filename }) =>
					filename.split(/[/\\]/).includes('node_modules') ? undefined : true
			},

			adapter: adapter(),

			// Addresses are built on the server and kept, in search results and in what was opened
			// lately, so they must mean the same from any page.
			paths: { relative: false }
		})
	],
	test: {
		// Unit tests. The design system has its own, and e2e/ holds those that need the running site.
		include: ['test/**/*.test.ts']
	}
});
