import { api } from '#lib/server/api.ts';
import type { SearchHit } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, url }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	return { q, hits: q ? await api<SearchHit[]>(fetch, ['search'], { q, limit: 50 }) : [] };
};
