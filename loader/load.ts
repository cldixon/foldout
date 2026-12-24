// Loads parsed bundles into the API: bun loader/load.ts [bundle folder...]
// Without arguments it loads every folder in pipeline/bundles.
import { Glob } from 'bun';
import { join } from 'node:path';

const API_URL = process.env.API_URL ?? 'http://localhost:8080';
const INGEST_TOKEN = process.env.INGEST_TOKEN;
const PARALLEL_UPLOADS = 8;

interface Page {
	image: string | null;
	public: boolean;
}

interface Block {
	annotation: { public: boolean; data: { image?: string } };
	content: unknown;
}

async function send(method: 'POST' | 'PUT', path: string, body: BodyInit, type: string) {
	const response = await fetch(new URL(path, API_URL), {
		method,
		body,
		headers: { authorization: `Bearer ${INGEST_TOKEN}`, 'content-type': type }
	});
	if (!response.ok) {
		throw new Error(`${method} ${path}: ${response.status} ${await response.text()}`);
	}
	return response;
}

/** The API may still be starting when a deploy runs this. */
async function waitForApi() {
	for (let attempt = 1; ; attempt++) {
		try {
			const response = await fetch(new URL('/healthz', API_URL));
			if (response.ok) return;
		} catch (error) {
			if (attempt === 30) throw error;
		}
		if (attempt === 30) throw new Error('The API is not healthy');
		await Bun.sleep(2000);
	}
}

async function load(folder: string) {
	const document = await Bun.file(join(folder, 'document.json')).json();
	const lines = (await Bun.file(join(folder, 'blocks.ndjson')).text()).split('\n');
	const blocks: Block[] = lines.filter(Boolean).map((line) => JSON.parse(line));

	const body = JSON.stringify({ document, blocks });
	const report = await send('POST', '/v1/ingest', body, 'application/json');
	console.log('Loaded', await report.json());

	const images = [
		...(document.pages as Page[]).filter((page) => page.public).map((page) => page.image),
		...blocks.filter((b) => b.annotation.public).map((b) => b.annotation.data.image)
	].filter((path) => path != null);

	const queue = images.values();
	const upload = async () => {
		for (const path of queue) {
			const file = Bun.file(join(folder, path));
			const url = `/v1/manuals/${document.document_id}/assets/${path}`;
			await send('PUT', url, await file.arrayBuffer(), file.type);
		}
	};
	await Promise.all(Array.from({ length: PARALLEL_UPLOADS }, upload));
	console.log(`Uploaded ${images.length} images for ${document.document_id}`);
}

if (!INGEST_TOKEN) throw new Error('INGEST_TOKEN is not set');

let folders = process.argv.slice(2);
if (folders.length === 0) {
	const bundles = join(import.meta.dir, '../pipeline/bundles');
	const documents = [...new Glob('*/document.json').scanSync(bundles)].sort();
	folders = documents.map((path) => join(bundles, path, '..'));
}
await waitForApi();
for (const folder of folders) await load(folder);
