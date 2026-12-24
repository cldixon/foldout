import { error } from '@sveltejs/kit';
import type { CommonParts, Publication } from '#lib/connections.ts';
import { count } from '#lib/manual.ts';
import { api } from '#lib/server/api.ts';
import type { PageServerLoad } from './$types';

/** What ties the library together, or one manual to the rest of it with `?manual=`. */
export const load: PageServerLoad = async ({ fetch, parent, url }) => {
	const { manuals } = await parent();
	const id = url.searchParams.get('manual') || undefined;
	const chosen = manuals.find((manual) => manual.id === id) ?? null;
	if (id && !chosen) error(404, 'Not found');

	const parts = (params: Record<string, string | number | undefined>) =>
		api<CommonParts>(fetch, ['connections', 'parts'], params);
	const catalogs = (chosen ? [chosen] : manuals).filter((manual) => count(manual, 'part_row') > 0);
	// Several catalogs each show their first few parts, and lead to the page for the rest.
	const limit = catalogs.length > 1 ? 10 : 500;

	const [shared, publications, within] = await Promise.all([
		parts({ manual: id, min_manuals: 2, limit: 500 }),
		api<Publication[]>(fetch, ['connections', 'publications'], { manual: id }),
		Promise.all(
			catalogs.map(async (manual) => ({
				manual,
				...(await parts({ manual: manual.id, limit }))
			}))
		)
	]);
	return { chosen, shared, publications, within };
};
