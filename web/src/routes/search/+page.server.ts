import { matchManuals } from '#lib/search.ts';
import { search } from '#lib/server/search.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, url, parent }) => {
	const q = url.searchParams.get('q')?.trim() ?? '';
	const manualId = url.searchParams.get('manual') || undefined;
	const { manuals } = await parent();
	const manual = manuals.find((m) => m.id === manualId);
	const found = q ? await search(fetch, manuals, q, manualId, 50) : null;
	return {
		q,
		results: found ? [...(manual ? [] : matchManuals(manuals, q)), ...found.results] : [],
		missing: found?.missing ?? false,
		close: found?.close ?? [],
		manual
	};
};
