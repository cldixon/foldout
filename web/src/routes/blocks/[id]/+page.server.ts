import { api } from '#lib/server/api.ts';
import type { BlockDetail, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	const block = await api<BlockDetail>(fetch, ['blocks', params.id]);
	const manual = await api<Manual>(fetch, ['manuals', block.manual_id]);
	return { block, manual };
};
