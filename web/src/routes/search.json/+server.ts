import { json } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import { search } from '#lib/server/search.ts';
import type { Found } from '#lib/search.ts';
import type { ManualSummary } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/** Search results for the palette, already sorted into kinds. */
export const GET: RequestHandler = async ({ fetch, url }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	if (!q) return json({ results: [], missing: false, close: [] } satisfies Found);
	const manuals = await api<ManualSummary[]>(fetch, ['manuals']);
	return json(await search(fetch, manuals, q, url.searchParams.get('manual') || undefined, 30));
};
