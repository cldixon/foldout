import { api } from '#lib/server/api.ts';
import { breakdownOf, otherNotes, smrPassages } from '#lib/server/assembly.ts';
import { blockHref, manualBlocks, unitOf } from '#lib/server/library.ts';
import { manualName } from '#lib/manual.ts';
import type { Bbox, Block, CalloutData, Manual, PartMatch, SheetData } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

const squeeze = (text: string) => text.toUpperCase().replace(/[^A-Z0-9]/g, '');

/** A part across the library: every parts-list row with this part number or stock number. */
export const load: PageServerLoad = async ({ fetch, params }) => {
	const rows = await api<PartMatch[]>(fetch, ['parts', params.number]);
	const ids = [...new Set(rows.map((row) => row.annotation.document_id))];
	const manuals = new Map(
		await Promise.all(
			ids.map(async (id) => {
				const manual = await api<Manual>(fetch, ['manuals', id]);
				return [id, { manual, data: await manualBlocks(fetch, manual) }] as const;
			})
		)
	);

	const places = rows.map(({ annotation, content }) => {
		const { manual, data } = manuals.get(annotation.document_id)!;
		const facts = annotation.data;
		// The callouts that point at this row, and the first sheet that has one.
		const callouts = annotation.links
			.filter((link) => link.type === 'callout' && link.target)
			.map((link) => data.blocks[data.at.get(link.target!) ?? -1] as unknown as Block<CalloutData> | undefined)
			.filter((callout) => callout !== undefined);
		const sheetId = callouts[0]?.annotation.parent_id;
		const sheet = data.blocks[data.at.get(sheetId ?? '') ?? -1] as unknown as Block<SheetData> | undefined;
		const figure = data.blocks.find(
			(b) => b.annotation.type === 'figure' && b.annotation.data.figure === facts.figure
		);
		const unit = unitOf(data, annotation.block_id);
		return {
			id: annotation.block_id,
			manualId: manual.id,
			manual: manualName(manual),
			figure: facts.figure && facts.figure !== 'BULK' ? facts.figure : '',
			figureTitle: String(figure?.annotation.data.title ?? ''),
			group: unit ? [unit.eyebrow, unit.title].filter(Boolean).join(' ') : '',
			item: facts.item,
			quantity: facts.quantity,
			partNumber: facts.part_number,
			cagec: facts.cagec,
			nsns: facts.nsns,
			usableOn: facts.usable_on ?? [],
			smr: facts.smr,
			description: content?.fields?.description ?? content?.text ?? '',
			notes: otherNotes(
				(content?.fields?.notes ?? []).filter((note) => !note.startsWith('UOC:')),
				facts
			),
			smr: facts.smr ?? {},
			breakdown: breakdownOf(data, annotation.block_id),
			href: blockHref(data, annotation.block_id),
			sheets: new Set(callouts.map((c) => c.annotation.parent_id)).size,
			source: [annotation.anchor, ...(annotation.continued ?? [])],
			picture:
				sheet?.annotation.data.image && sheet.annotation.parent_id
					? {
							sheet: sheet.annotation.data.sheet,
							image: sheet.annotation.data.image,
							viewBox: sheet.annotation.data.view_box,
							marks: callouts
								.filter((c) => c.annotation.parent_id === sheetId)
								.map((c) => ({
									box: c.annotation.anchor.bbox as Bbox,
									points: c.annotation.data.targets.map((t) => t.point)
								}))
						}
					: null
		};
	});

	const asked = squeeze(params.number);
	const byStock = places.length > 0 && places.every((p) => squeeze(p.partNumber) !== asked);
	return {
		number: params.number,
		/** True when the number asked for is a stock number, which several part numbers can share. */
		byStock,
		places,
		/** Where each manual explains its codes. */
		passages: Object.fromEntries(
			[...manuals].map(([id, { data }]) => {
				const { code, missingNumber } = smrPassages(data);
				return [
					id,
					{
						code: code ? blockHref(data, code) : null,
						missingNumber: missingNumber ? blockHref(data, missingNumber) : null
					}
				];
			})
		),
		equipment: [...manuals.values()].flatMap(({ manual }) =>
			(manual.document.equipment ?? []).map((e) => ({ ...e, manualId: manual.id }))
		)
	};
};
