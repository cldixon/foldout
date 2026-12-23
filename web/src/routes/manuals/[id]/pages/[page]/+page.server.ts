import { error } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import type { Block, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	if (!/^[1-9]\d{0,5}$/.test(params.page)) error(404, 'Not found');
	const [manual, blocks] = await Promise.all([
		api<Manual>(fetch, ['manuals', params.id]),
		api<Block[]>(fetch, ['manuals', params.id, 'blocks'], { page: params.page, limit: 2000 })
	]);
	const { pages, ...document } = manual.document;
	const page = pages.find((p) => p.page === Number(params.page));
	if (!page) error(404, 'Not found');
	return { manual: { id: manual.id, document }, page, blocks };
};
