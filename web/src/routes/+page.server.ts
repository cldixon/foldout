import { covers } from '#lib/server/covers.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, parent }) => {
	const { manuals } = await parent();
	return { covers: await covers(fetch, manuals.slice(0, 6)) };
};
