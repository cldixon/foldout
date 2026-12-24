import { readdirSync, readFileSync } from 'node:fs';
import type { Block, Manual } from '#lib/types.ts';

const ROOT = new URL('../../pipeline/bundles/', import.meta.url);

export interface Bundle {
	manual: Manual;
	/** The blocks that the API serves, in reading order. */
	blocks: Block[];
}

/** The parsed manuals in the repository, as the API returns them. */
export const bundles: Bundle[] = readdirSync(ROOT)
	.sort()
	.map((id) => {
		const read = (name: string) => readFileSync(new URL(`${id}/${name}`, ROOT), 'utf8');
		const records = read('blocks.ndjson').split('\n').filter(Boolean);
		return {
			manual: { id, ingested_at: '2026-01-01T00:00:00Z', document: JSON.parse(read('document.json')) },
			blocks: records
				.map((line) => JSON.parse(line) as Block<Record<string, unknown>> & Withheld)
				.filter((block) => block.annotation.public)
		};
	});

interface Withheld {
	annotation: { public: boolean };
}

/** Answers `GET /v1/manuals/{id}/blocks` with these blocks, and records what was asked. */
export function blocksApi(blocks: Block[]) {
	const asked: string[] = [];
	const fetch = (async (input: string | URL | Request) => {
		const url = new URL(input instanceof Request ? input.url : input);
		asked.push(url.pathname + url.search);
		const offset = Number(url.searchParams.get('offset') ?? 0);
		const limit = Number(url.searchParams.get('limit') ?? 500);
		return Response.json(blocks.slice(offset, offset + limit));
	}) as typeof globalThis.fetch;
	return { fetch, asked };
}

let made = 0;

/** A block with only what a test is about. */
export function block(
	type: string,
	key: string,
	parent: Block | null,
	text = '',
	data: Record<string, unknown> = {},
	links: Block['annotation']['links'] = []
): Block {
	return {
		annotation: {
			block_id: key,
			document_id: 'm',
			key,
			type,
			parent_id: parent?.annotation.block_id ?? null,
			anchor: { page: 1, bbox: [0, 0, 10, 10] },
			links,
			data
		},
		content: { text }
	};
}

/** A manual that no other test has loaded, so that nothing comes from the cache. */
export function newManual(): Pick<Manual, 'id' | 'ingested_at'> {
	return { id: `manual-${++made}`, ingested_at: 'first' };
}
