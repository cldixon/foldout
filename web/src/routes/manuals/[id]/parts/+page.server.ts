import { manualBlocks, partLine } from '#lib/server/library.ts';
import type { Block, PartRowData } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

/** Every row of the manual's parts lists, in the order they are printed. */
export const load: PageServerLoad = async ({ fetch, parent }) => {
	const { manual } = await parent();
	const data = await manualBlocks(fetch, manual);
	return {
		parts: data.blocks
			.filter(({ annotation }) => annotation.type === 'part_row')
			.map((block) => {
				const row = block as unknown as Block<PartRowData>;
				return { ...partLine(data, block), figure: row.annotation.data.figure ?? '' };
			})
	};
};
