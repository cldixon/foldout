import { closeResult, isMissing, matchManuals, toResults, withoutParts, type Found } from '#lib/search.ts';
import type { ClosePart, ManualSummary, SearchHit } from '#lib/types.ts';
import { api } from './api';
import { blockHref, headingOver, manualBlocks } from './library';

/**
 * Searches the library and says where each result is. The API's hits name a block and its manual;
 * the heading that a passage is under, and its address in the reader, come from the manual's
 * blocks.
 */
export async function search(
	fetch: typeof globalThis.fetch,
	manuals: ManualSummary[],
	q: string,
	manualId: string | undefined,
	limit: number
): Promise<Found> {
	const hits = await api<SearchHit[]>(fetch, ['search'], { q, manual: manualId, limit });
	const missing = isMissing(hits, q) && matchManuals(manuals, q).length === 0;
	const close = missing
		? await api<ClosePart[]>(fetch, ['parts', q, 'close'], { manual: manualId }).catch(() => [])
		: [];
	const results = toResults(missing ? withoutParts(hits) : hits, q, manuals);
	const ids = new Set(
		results.flatMap((r) => (r.blockId && r.manualId && r.kind !== 'part' ? [r.manualId] : []))
	);
	const loaded = new Map(
		await Promise.all(
			[...ids].map(async (id) => {
				const manual = manuals.find((m) => m.id === id);
				// A manual that cannot be read just now leaves its results with their lasting addresses.
				const data = manual ? await manualBlocks(fetch, manual).catch(() => null) : null;
				return [id, data] as const;
			})
		)
	);
	const placed = results.map((result) => {
		const data = loaded.get(result.manualId ?? '');
		if (!data || !result.blockId) return result;
		const heading = result.kind === 'text' ? headingOver(data, result.blockId) : '';
		return {
			...result,
			href: blockHref(data, result.blockId) ?? result.href,
			where: [heading, result.where].filter(Boolean).join(' · ')
		};
	});
	return { results: placed, missing, close: close.map(closeResult) };
}
