import { api } from '#lib/server/api.ts';
import type { Block, PartRowData } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

const BATCH = 2000;

/** Every row of the manual's parts lists, in the order they are printed. */
export const load: PageServerLoad = async ({ fetch, params }) => {
	const rows: Block<PartRowData>[] = [];
	for (let offset = 0; ; offset += BATCH) {
		const batch = await api<Block<PartRowData>[]>(fetch, ['manuals', params.id, 'blocks'], {
			type: 'part_row',
			offset,
			limit: BATCH
		});
		rows.push(...batch);
		if (batch.length < BATCH) break;
	}
	return {
		parts: rows.map(({ annotation, content }) => ({
			id: annotation.block_id,
			figure: annotation.data.figure ?? '',
			item: annotation.data.item,
			indent: annotation.data.indent,
			partNumber: annotation.data.part_number,
			cagec: annotation.data.cagec,
			nsns: annotation.data.nsns,
			quantity: annotation.data.quantity,
			description: content?.fields?.description ?? content?.text ?? '',
			page: annotation.anchor.page
		}))
	};
};
