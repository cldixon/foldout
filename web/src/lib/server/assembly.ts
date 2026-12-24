import { assemblyPlaces, parentRows, sameModel, type AssemblyPlace } from '#lib/assembly.ts';
import { figureHref, partHref } from '#lib/manual.ts';
import { smrHint } from '#lib/smr.ts';
import type { Block, FigureData, PartRowData } from '#lib/types.ts';
import type { ManualBlocks } from './library';

type Row = Block<PartRowData>;

interface Assemblies {
	byId: Map<string, Row>;
	/** The rows of each figure's parts list. */
	byFigure: Map<string, Row[]>;
	/** The rows listed under a row. */
	under: Map<string, Row[]>;
	/** The rows that a figure breaks down. */
	brokenDown: Map<string, Row[]>;
	places: Map<string, AssemblyPlace>;
}

const known = new WeakMap<ManualBlocks, Assemblies>();

/** How the parts of a manual go together, worked out once from the links between its rows. */
export function assemblies(data: ManualBlocks): Assemblies {
	const kept = known.get(data);
	if (kept) return kept;
	const rows = data.blocks.filter((b) => b.annotation.type === 'part_row') as unknown as Row[];
	const byId = new Map(rows.map((row) => [row.annotation.block_id, row]));
	const under = new Map<string, Row[]>();
	const brokenDown = new Map<string, Row[]>();
	const add = (map: Map<string, Row[]>, key: string, row: Row) =>
		map.set(key, [...(map.get(key) ?? []), row]);
	for (const row of rows) {
		for (const parent of parentRows(row, byId)) add(under, parent.annotation.block_id, row);
		for (const link of row.annotation.links) {
			const figure = link.type === 'breakdown' && figureAt(data, link.target);
			if (figure) add(brokenDown, figure.figure, row);
		}
	}
	const made = {
		byId,
		byFigure: Map.groupBy(rows, (row) => row.annotation.data.figure ?? ''),
		under,
		brokenDown,
		places: assemblyPlaces(data.manualId, rows)
	};
	known.set(data, made);
	return made;
}

function figureAt(data: ManualBlocks, id: string | null): FigureData | undefined {
	const block = data.blocks[data.at.get(id ?? '') ?? -1] as unknown as Block<FigureData> | undefined;
	return block?.annotation.data;
}

const topRows = (rows: Row[] = []) => rows.filter((row) => row.annotation.data.indent === 0);
const samePart = (a: Row, b: Row) =>
	a.annotation.data.part_number === b.annotation.data.part_number &&
	a.annotation.data.cagec === b.annotation.data.cagec;

function component(row: Row) {
	const { annotation, content } = row;
	return {
		id: annotation.block_id,
		partNumber: annotation.data.part_number,
		description: content?.fields?.description ?? content?.text ?? '',
		quantity: annotation.data.quantity,
		nsns: annotation.data.nsns,
		usableOn: annotation.data.usable_on ?? [],
		hint: smrHint(annotation.data.smr),
		href: partHref(annotation.data.part_number)
	};
}

export type Component = ReturnType<typeof component>;

/**
 * What a row is part of, what it contains and what it is made from. A figure that breaks an
 * assembly down either repeats the assembly as a row with its parts under it, or is that
 * assembly's parts from top to bottom.
 */
export function breakdownOf(data: ManualBlocks, id: string) {
	const { byId, byFigure, under, brokenDown } = assemblies(data);
	const row = byId.get(id);
	if (!row) return { partOf: [], contains: [], madeFrom: [], figure: null };
	const { links, data: facts } = row.annotation;

	let partOf = parentRows(row, byId);
	if (partOf.length === 0 && facts.indent === 0 && facts.figure) {
		const top = topRows(byFigure.get(facts.figure));
		partOf = (brokenDown.get(facts.figure) ?? []).filter(
			(whole) => !top.some((r) => samePart(r, whole)) && sameModel(row, whole)
		);
	}

	const figure = figureAt(data, links.find((link) => link.type === 'breakdown')?.target ?? null);
	let contains = under.get(id) ?? [];
	if (contains.length === 0 && figure) {
		const top = topRows(byFigure.get(figure.figure));
		const itself = top.find((r) => samePart(r, row));
		contains = itself
			? (under.get(itself.annotation.block_id) ?? [])
			: top.filter((r) => sameModel(row, r));
	}

	return {
		partOf: partOf.map(component),
		contains: contains.map(component),
		madeFrom: links
			.filter((link) => link.type === 'made_from')
			.map((link) => {
				const stock = byId.get(link.target ?? '');
				return {
					/** Null when the manual's own list of bulk stock does not have it. */
					stock: stock ? component(stock) : null,
					printed: facts.make_from
						? `${facts.make_from.part_number}, maker ${facts.make_from.cagec}`
						: (link.ref ?? ''),
					amount: /^AS REQ/.test(facts.make_from?.amount ?? '')
						? 'as much as required'
						: (facts.make_from?.amount ?? '')
				};
			}),
		figure: figure
			? {
					figure: figure.figure,
					title: figure.title,
					href: figureHref(data.manualId, figure.figure)
				}
			: null
	};
}

/** The notes that say more than the breakdown does. Lines wrapped in print are joined again. */
export function otherNotes(notes: string[], facts: PartRowData): string[] {
	const make = facts.make_from;
	const joined = notes.join(' ').replace(/\s+/g, ' ');
	if (make && /^MAKE FROM/.test(joined)) {
		const rest = joined
			.replace(/^MAKE FROM (P\/N )?/, '')
			.replace(`${make.part_number} (${make.cagec})`, '')
			.replace(make.amount ?? '', '')
			.replace(/[\s,]+/g, '');
		return rest ? [joined] : [];
	}
	return notes.filter((note) => !(facts.see_figure && /^\(SEE FIGURE \w+ FOR PARTS/.test(note)));
}

/** Where a manual explains its SMR codes, found by the words it uses. */
export function smrPassages(data: ManualBlocks) {
	const find = (words: RegExp) =>
		data.blocks.find(
			(b) => b.annotation.type === 'paragraph' && words.test(b.content?.text ?? '')
		)?.annotation.block_id;
	return {
		code: find(/Source, Maintenance,? and Recoverability \(SMR\) code is/i),
		/** What to do about a stocked part that has no stock number yet. */
		missingNumber: find(/missing from "?P"? source coded items have been applied for/i)
	};
}
