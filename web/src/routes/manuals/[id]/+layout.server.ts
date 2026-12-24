import { api } from '#lib/server/api.ts';
import { toFigure, toSection } from '#lib/manual.ts';
import type { Block, FigureData, Manual } from '#lib/types.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every view of a manual needs: the manual, its headings and its figures. This runs once
 * for a manual, not once for each page that is opened in it.
 */
export const load: LayoutServerLoad = async ({ fetch, params }) => {
	const [manual, sections, figures] = await Promise.all([
		api<Manual>(fetch, ['manuals', params.id]),
		api<Block[]>(fetch, ['manuals', params.id, 'blocks'], { type: 'section', limit: 2000 }),
		api<Block<FigureData>[]>(fetch, ['manuals', params.id, 'blocks'], {
			type: 'figure',
			limit: 2000
		})
	]);
	return { manual, sections: sections.map(toSection), figures: figures.map(toFigure) };
};
