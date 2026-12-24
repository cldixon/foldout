import { error } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import type { Block } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params, parent }) => {
	if (!/^[1-9]\d{0,5}$/.test(params.page)) error(404, 'Not found');
	const [{ manual }, blocks] = await Promise.all([
		parent(),
		api<Block[]>(fetch, ['manuals', params.id, 'blocks'], { page: params.page, limit: 2000 })
	]);
	const page = manual.document.pages.find((p) => p.page === Number(params.page));
	if (!page) error(404, 'Not found');
	return { page, blocks };
};
