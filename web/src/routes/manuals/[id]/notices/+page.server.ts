import { blockHref, manualBlocks, unitOf } from '#lib/server/library.ts';
import type { PageServerLoad } from './$types';

/** Every danger, warning, caution and note in the manual, with the unit that each is in. */
export const load: PageServerLoad = async ({ fetch, parent }) => {
	const { manual } = await parent();
	const data = await manualBlocks(fetch, manual);
	return {
		notices: data.blocks
			.filter(({ annotation }) => annotation.type === 'notice')
			.map(({ annotation, content }) => {
				const unit = unitOf(data, annotation.block_id);
				const parent = data.blocks[data.at.get(annotation.parent_id ?? '') ?? -1];
				return {
					id: annotation.block_id,
					severity: typeof annotation.data.severity === 'string' ? annotation.data.severity : 'note',
					text: content?.text ?? '',
					href: blockHref(data, annotation.block_id),
					unit: unit ? [unit.eyebrow, unit.title].filter(Boolean).join(' ') : '',
					/** The table that the notice is printed in, when it is in one. */
					within:
						parent?.annotation.type === 'table'
							? `Table ${parent.annotation.data.table}. ${parent.annotation.data.title}`
							: ''
				};
			})
	};
};
