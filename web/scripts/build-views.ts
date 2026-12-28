// Builds src/views into the one file that the MCP server sends to a chat. The API is built from its
// own folder, so the file is committed there: bun run build:views
import { svelte } from '@sveltejs/vite-plugin-svelte';
import tailwindcss from '@tailwindcss/vite';
import { fileURLToPath } from 'node:url';
import { build, type Rolldown } from 'vite';

const at = (path: string) => fileURLToPath(new URL(path, import.meta.url));

const { output } = (await build({
	configFile: false,
	root: at('..'),
	logLevel: 'warn',
	plugins: [tailwindcss(), svelte({ configFile: false, compilerOptions: { runes: true } })],
	build: {
		write: false,
		cssCodeSplit: false,
		modulePreload: false,
		rolldownOptions: { input: at('../src/views/main.ts') }
	}
})) as Rolldown.RolldownOutput;

const file = (type: string) => {
	const found = output.filter((f) => f.fileName.endsWith(type));
	if (found.length !== 1) throw new Error(`Expected one ${type} file, not ${found.length}`);
	const [only] = found;
	return only.type === 'chunk' ? only.code : String(only.source);
};

// Nothing in the script may close its own tag. `data-tool` is filled in by the API.
const html = `<!doctype html>
<html lang="en" data-tool="">
<meta charset="utf-8">
<meta name="viewport" content="width=device-width">
<title>Foldout</title>
<style>${file('.css').trim()}</style>
<body>
<script type="module">${file('.js').trim().replaceAll('</script', '<\\/script')}</script>
</body>
</html>
`;
await Bun.write(at('../../api/views/view.html'), html);
