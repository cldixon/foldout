import { covers } from '#lib/server/covers.ts';
import type { PageServerLoad } from './$types';

/** The drawings that stand for each manual in the list. */
export const load: PageServerLoad = async ({ fetch, parent }) => {
	const { manuals } = await parent();
	return { covers: await covers(fetch, manuals) };
};
