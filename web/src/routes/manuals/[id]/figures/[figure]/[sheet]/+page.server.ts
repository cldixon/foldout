import { error } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import { itemSheets, manualBlocks } from '#lib/server/library.ts';
import type { FigureSheet } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params, parent }) => {
	if (!/^[1-9]\d{0,3}$/.test(params.sheet)) error(404, 'Not found');
	const shown = await api<FigureSheet>(fetch, [
		'manuals',
		params.id,
		'figures',
		params.figure,
		'sheets',
		params.sheet
	]);
	// The layout has read the manual's blocks already, so this only looks through them.
	const blocks = await manualBlocks(fetch, (await parent()).manual);
	return { ...shown, item_sheets: itemSheets(blocks, shown.figure.annotation.block_id) };
};
