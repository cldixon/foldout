import { api } from '#lib/server/api.ts';
import type { BlockDetail, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params }) => {
	const block = await api<BlockDetail>(fetch, ['blocks', params.id]);
	const manual = await api<Manual>(fetch, ['manuals', block.annotation.document_id]);
	const { pages: _, ...document } = manual.document;
	return { block, manual: { id: manual.id, document } };
};
