import { error } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import type { FigureSheet } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	if (!/^[1-9]\d{0,3}$/.test(params.sheet)) error(404, 'Not found');
	return api<FigureSheet>(fetch, [
		'manuals',
		params.id,
		'figures',
		params.figure,
		'sheets',
		params.sheet
	]);
};
