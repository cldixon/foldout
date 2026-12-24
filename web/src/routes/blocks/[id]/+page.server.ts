import { error, redirect } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import { blockHref, manualBlocks } from '#lib/server/library.ts';
import type { BlockDetail, Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

/**
 * The lasting address of a block, which agents cite and other sites link to. It leads to wherever
 * the app shows the block: its place in the reader, or its drawing.
 */
export const load: PageServerLoad = async ({ fetch, params }) => {
	const block = await api<BlockDetail>(fetch, ['blocks', params.id]);
	const manual = await api<Manual>(fetch, ['manuals', block.annotation.document_id]);
	const href = blockHref(await manualBlocks(fetch, manual), params.id);
	if (!href) error(404, 'Not found');
	redirect(307, href);
};
