import { manualBlocks } from '#lib/server/library.ts';
import { schedule } from '#lib/server/schedule.ts';
import type { PageServerLoad } from './$types';

/** The manual's maintenance tasks by interval, narrowed by the filters in the address. */
export const load: PageServerLoad = async ({ fetch, parent, url }) => {
	const { manual } = await parent();
	const asked = (name: string) => url.searchParams.get(name)?.trim() ?? '';
	return {
		tasks: schedule(await manualBlocks(fetch, manual), {
			equipment: asked('equipment'),
			part: asked('part'),
			every: asked('every'),
			q: asked('q')
		})
	};
};
