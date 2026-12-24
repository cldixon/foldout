import { api } from '#lib/server/api.ts';
import type { Manual, ManualSummary, SearchHit } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, url }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	const manualId = url.searchParams.get('manual') || undefined;
	const [hits, manual] = await Promise.all([
		q ? api<SearchHit[]>(fetch, ['search'], { q, manual: manualId, limit: 50 }) : [],
		manualId ? api<Manual>(fetch, ['manuals', manualId]).then(summary) : undefined
	]);
	return { q, hits, manual };
};

/** The manual without its list of pages, which this page has no use for. */
function summary({ id, document: { pages: _, ...document } }: Manual): ManualSummary {
	return { id, document };
}
