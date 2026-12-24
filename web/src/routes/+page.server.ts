import { missing, type CommonParts, type Publication } from '#lib/connections.ts';
import { api } from '#lib/server/api.ts';
import type { PageServerLoad } from './$types';

/** The numbers in the panel about connections. The rest of the page does without them if they fail. */
export const load: PageServerLoad = async ({ fetch }) => {
	const parts = (params: Record<string, number>) =>
		api<CommonParts>(fetch, ['connections', 'parts'], params);
	try {
		const [common, shared, publications] = await Promise.all([
			parts({ limit: 1 }),
			parts({ limit: 1, min_manuals: 2 }),
			api<Publication[]>(fetch, ['connections', 'publications'])
		]);
		return {
			connections: {
				common: common.total,
				shared: shared.total,
				cited: publications.length,
				missing: missing(publications).length
			}
		};
	} catch {
		return { connections: null };
	}
};
