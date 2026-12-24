import { defineConfig } from '@playwright/test';

const API = 'http://localhost:8180';
const SITE = 'http://localhost:4180';
const TOKEN = 'e2e';
// The tests load the real manuals into this database, replacing any copies that it has.
const DATABASE_URL =
	process.env.DATABASE_URL ?? 'postgres://foldout:foldout@localhost:5432/foldout';
// The database names the files in this folder, so it goes with that database.
const FILES_DIR = process.env.FILES_DIR ?? '../.files';

/**
 * Tests of the whole product: the API, the loader and the built site, run as they are when
 * deployed. Needs Postgres, and `bun run build` first.
 */
export default defineConfig({
	testDir: 'e2e',
	globalSetup: './e2e/load.ts',
	fullyParallel: true,
	forbidOnly: !!process.env.CI,
	reporter: process.env.CI ? [['github'], ['list']] : 'list',
	use: {
		baseURL: SITE,
		// GitHub's runners have Chrome, so no browser has to be downloaded there. CHROME_PATH names
		// one to use instead of Playwright's own.
		channel: process.env.CI ? 'chrome' : undefined,
		launchOptions: { executablePath: process.env.CHROME_PATH || undefined },
		trace: 'off'
	},
	metadata: { API, TOKEN },
	webServer: [
		{
			command: 'cargo run --locked --manifest-path ../api/Cargo.toml',
			url: `${API}/healthz`,
			env: { DATABASE_URL, FILES_DIR, INGEST_TOKEN: TOKEN, PORT: '8180', WEB_URL: SITE },
			timeout: 300_000
		},
		{
			command: 'bun build/index.js',
			url: `${SITE}/healthz`,
			env: { API_URL: API, PORT: '4180' }
		}
	]
});
