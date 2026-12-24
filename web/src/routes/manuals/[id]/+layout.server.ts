import { api } from '#lib/server/api.ts';
import { figureList, firstUnit, manualBlocks, unitSummary } from '#lib/server/library.ts';
import { scheduleCounts } from '#lib/server/schedule.ts';
import type { Manual } from '#lib/types.ts';
import type { LayoutServerLoad } from './$types';

/**
 * What every view of a manual needs: the manual, the units that the reader shows it in, and its
 * figures. This runs once for a manual, not once for each page that is opened in it.
 */
export const load: LayoutServerLoad = async ({ fetch, params }) => {
	const manual = await api<Manual>(fetch, ['manuals', params.id]);
	const blocks = await manualBlocks(fetch, manual);
	const types = new Map<string, number>();
	for (const { annotation } of blocks.blocks) {
		types.set(annotation.type, (types.get(annotation.type) ?? 0) + 1);
	}
	return {
		manual,
		units: blocks.units.map(unitSummary),
		firstUnit: firstUnit(blocks)?.key ?? null,
		figures: figureList(blocks),
		/** How many blocks of each type can be shown, which is fewer than the manual has when some are withheld. */
		shown: Object.fromEntries(types),
		/** How many maintenance tasks there are at each interval. Most kinds of manual have none. */
		schedule: scheduleCounts(blocks),
		trust: blocks.blocks[0]?.annotation.trust ?? 'ai_parsed'
	};
};
