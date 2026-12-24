import { blockHref, manualBlocks, unitOf } from '#lib/server/library.ts';
import type { PageServerLoad } from './$types';

/** The manual's tables, with the unit that each is in and how many rows it has. */
export const load: PageServerLoad = async ({ fetch, parent }) => {
	const { manual } = await parent();
	const data = await manualBlocks(fetch, manual);
	const rows = new Map<string, number>();
	for (const { annotation } of data.blocks) {
		if (annotation.type !== 'table_row' || annotation.data.kind !== 'row') continue;
		// A row under another row belongs to the table above both.
		let parent = annotation.parent_id;
		for (let block; parent && (block = data.blocks[data.at.get(parent) ?? -1]);) {
			if (block.annotation.type === 'table') break;
			parent = block.annotation.parent_id;
		}
		if (parent) rows.set(parent, (rows.get(parent) ?? 0) + 1);
	}
	return {
		tables: data.blocks
			.filter(({ annotation }) => annotation.type === 'table')
			.map(({ annotation }) => {
				const unit = unitOf(data, annotation.block_id);
				return {
					id: annotation.block_id,
					number: String(annotation.data.table ?? ''),
					title: String(annotation.data.title ?? ''),
					rows: rows.get(annotation.block_id) ?? 0,
					href: blockHref(data, annotation.block_id),
					unit: unit ? [unit.eyebrow, unit.title].filter(Boolean).join(' ') : ''
				};
			})
	};
};
