import { error } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import type { Block, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params, url }) => {
	const pageNumber = Number(url.searchParams.get('page') ?? 1);
	if (!Number.isInteger(pageNumber) || pageNumber < 1 || pageNumber > 100_000) {
		error(404, 'Not found');
	}
	const [manual, blocks] = await Promise.all([
		api<Manual>(fetch, ['manuals', params.id]),
		api<Block[]>(fetch, ['manuals', params.id, 'blocks'], { page: pageNumber, limit: 2000 })
	]);
	return { manual, blocks, pageNumber };
};
