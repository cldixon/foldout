import { missing, type Publication } from '#lib/connections.ts';
import { api } from '#lib/server/api.ts';
import type { PageServerLoad } from './$types';

/** How many publications the manual cites. The page does without it if the API cannot say. */
export const load: PageServerLoad = async ({ fetch, params }) => {
	try {
		const cited = await api<Publication[]>(fetch, ['connections', 'publications'], {
			manual: params.id
		});
		return { cited: { total: cited.length, missing: missing(cited).length } };
	} catch {
		return { cited: null };
	}
};
