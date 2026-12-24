import { execFileSync } from 'node:child_process';
import type { FullConfig } from '@playwright/test';

/** Fills the library as a deploy does, with the loader and every manual in the repository. */
export default function load(config: FullConfig) {
	const { API, TOKEN } = config.metadata;
	execFileSync('bun', ['../loader/load.ts'], {
		env: { ...process.env, API_URL: API, INGEST_TOKEN: TOKEN },
		stdio: 'inherit'
	});
}
