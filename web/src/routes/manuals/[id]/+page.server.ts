import { api } from '#lib/server/api.ts';
import type { Block, FigureData, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	const [manual, figures] = await Promise.all([
		api<Manual>(fetch, ['manuals', params.id]),
		api<Block<FigureData>[]>(fetch, ['manuals', params.id, 'blocks'], { type: 'figure' })
	]);
	return { manual, figures };
};
