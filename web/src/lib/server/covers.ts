import { drawingCrop } from '#lib/figures.ts';
import { api } from '#lib/server/api.ts';
import type { Block, Cover, ManualSummary, SheetData } from '#lib/types.ts';

/** How many drawings stand for a manual. */
const SHOWN = 3;

/**
 * A few drawings to stand for each manual that has them: the first sheet of its first figures.
 * A manual with fewer, or one that could not be asked, has none and is shown by its number.
 */
export async function covers(
	fetch: typeof globalThis.fetch,
	manuals: ManualSummary[]
): Promise<Record<string, Cover[]>> {
	const found = await Promise.all(
		manuals.map(async (manual): Promise<[string, Cover[]]> => {
			if ((manual.document.block_counts?.figure ?? 0) < SHOWN) return [manual.id, []];
			try {
				const sheets = await api<Block<SheetData>[]>(fetch, ['manuals', manual.id, 'blocks'], {
					type: 'figure_sheet',
					limit: SHOWN * 4
				});
				const first = sheets
					.filter(({ annotation }) => annotation.data.sheet === 1 && annotation.data.image)
					.slice(0, SHOWN)
					.map(({ annotation }) => ({
						image: annotation.data.image!,
						viewBox: annotation.data.view_box,
						crop: drawingCrop(annotation.data.image, annotation.data.view_box, annotation.anchor.bbox)
					}));
				return [manual.id, first.length === SHOWN ? first : []];
			} catch {
				return [manual.id, []];
			}
		})
	);
	return Object.fromEntries(found);
}
