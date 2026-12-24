import { drawingCrop } from '#lib/figures.ts';
import { figureHref, headingText, partHref, readHref, sourcePageHref } from '#lib/manual.ts';
import { smrHint } from '#lib/smr.ts';
import type {
	Block,
	FigureData,
	FigureSummary,
	Manual,
	PartLine,
	PartRowData,
	ReaderNode,
	Reference,
	SheetData,
	SourceRegion,
	UnitSummary
} from '#lib/types.ts';
import { api } from './api';
import { assemblies } from './assembly';

/**
 * A manual's blocks, kept in memory so that the reader can show a chapter without asking the API
 * for each of its pages. The API has no way yet to ask for the blocks under a heading; when it
 * has one, this can go.
 */
export interface ManualBlocks {
	manualId: string;
	blocks: Block[];
	/** Where each block is in `blocks`, by its id. */
	at: Map<string, number>;
	units: Unit[];
}

export interface Unit extends UnitSummary {
	/** The unit's blocks are `blocks[start]` up to `blocks[end]`, which is not one of them. */
	start: number;
	end: number;
}

const BATCH = 2000;
/** How many manuals to keep. The one that was read longest ago goes first. */
const KEEP = 12;

const cache = new Map<string, { stamp: string; data: Promise<ManualBlocks> }>();

export function manualBlocks(
	fetch: typeof globalThis.fetch,
	manual: Pick<Manual, 'id' | 'ingested_at'> & { document?: { block_counts?: Record<string, number> } }
): Promise<ManualBlocks> {
	const stamp = manual.ingested_at ?? '';
	const kept = cache.get(manual.id);
	cache.delete(manual.id);
	if (kept && kept.stamp === stamp) {
		cache.set(manual.id, kept);
		return kept.data;
	}
	const counted = Object.values(manual.document?.block_counts ?? {}).reduce((a, b) => a + b, 0);
	const data = load(fetch, manual.id, counted);
	cache.set(manual.id, { stamp, data });
	data.catch(() => cache.delete(manual.id));
	for (const id of cache.keys()) {
		if (cache.size <= KEEP) break;
		cache.delete(id);
	}
	return data;
}

async function load(
	fetch: typeof globalThis.fetch,
	manualId: string,
	counted: number
): Promise<ManualBlocks> {
	// The manual says about how many blocks it has, so most of them can be asked for at once.
	const ahead = await Promise.all(
		Array.from({ length: Math.floor(counted / BATCH) }, (_, n) =>
			api<Block[]>(fetch, ['manuals', manualId, 'blocks'], { offset: n * BATCH, limit: BATCH })
		)
	);
	const blocks: Block[] = [];
	for (const batch of ahead) {
		blocks.push(...batch);
		if (batch.length < BATCH) return ready(manualId, blocks);
	}
	for (let offset = blocks.length; ; offset += BATCH) {
		const batch = await api<Block[]>(fetch, ['manuals', manualId, 'blocks'], {
			offset,
			limit: BATCH
		});
		blocks.push(...batch);
		if (batch.length < BATCH) break;
	}
	return ready(manualId, blocks);
}

function ready(manualId: string, blocks: Block[]): ManualBlocks {
	const at = new Map(blocks.map((block, i) => [block.annotation.block_id, i]));
	return { manualId, blocks, at, units: findUnits(blocks) };
}

const isHeading = (block: Block) =>
	block.annotation.type === 'section' || block.annotation.type === 'index';

/**
 * Splits a manual into the parts that the reader shows one at a time. Each top heading is one,
 * except that a grouping the parser named ("Repair parts list") gives way to the headings in it.
 */
function findUnits(blocks: Block[]): Unit[] {
	const starts: { index: number; root: number }[] = [];
	const tops = blocks.flatMap((block, i) => (block.annotation.parent_id === null ? [i] : []));
	tops.forEach((top, n) => {
		const end = tops[n + 1] ?? blocks.length;
		const { annotation } = blocks[top];
		const inner: number[] = [];
		for (let i = top + 1; i < end; i++) {
			const child = blocks[i].annotation;
			if (child.parent_id === annotation.block_id && child.type === 'section') inner.push(i);
		}
		if (annotation.data.implied !== true || inner.length === 0) {
			starts.push({ index: top, root: top });
			return;
		}
		// What the grouping holds before its first heading is a unit of its own when it says anything.
		const own = blocks.slice(top + 1, inner[0]).some((b) => b.annotation.type !== 'toc_entry');
		if (own) starts.push({ index: top, root: top });
		inner.forEach((i, k) => starts.push({ index: k === 0 && !own ? top : i, root: i }));
	});
	if (starts.length > 0) starts[0].index = 0;

	return starts.map(({ index, root }, n) => {
		const block = blocks[root];
		const end = starts[n + 1]?.index ?? blocks.length;
		const { eyebrow, title } = headingParts(block);
		const sections = [];
		for (let i = root + 1; i < end; i++) {
			const inner = blocks[i];
			if (isHeading(inner) && inner.annotation.parent_id === block.annotation.block_id) {
				sections.push({
					id: inner.annotation.block_id,
					label: headingLabel(inner),
					page: inner.annotation.anchor.page
				});
			}
		}
		return {
			key: block.annotation.key,
			id: block.annotation.block_id,
			eyebrow,
			title,
			page: block.annotation.anchor.page,
			implied: block.annotation.data.implied === true,
			sections,
			start: index,
			end
		};
	});
}

function headingLabel({ annotation, content }: Block): string {
	const title = typeof annotation.data.title === 'string' ? annotation.data.title : '';
	return (headingText(content?.text) || headingText(title) || annotation.key).replace(/\.$/, '');
}

/** "CHAPTER 3 DESIGN AND SELECTION" is printed as a number and a title. This tells them apart. */
function headingParts(block: Block): { eyebrow: string; title: string } {
	const printed = headingLabel(block);
	const title = headingText(
		typeof block.annotation.data.title === 'string' ? block.annotation.data.title : ''
	);
	if (title && printed.length > title.length && printed.toLowerCase().endsWith(title.toLowerCase())) {
		return {
			eyebrow: printed.slice(0, printed.length - title.length).trim(),
			title: printed.slice(printed.length - title.length)
		};
	}
	const numbered = printed.match(/^((?:SECTION|CHAPTER|APPENDIX|GROUP)\s+[\w-]+\.?)\s+(.+)$/i);
	if (numbered) return { eyebrow: numbered[1], title: numbered[2] };
	return { eyebrow: '', title: printed };
}

export function unitSummary({ start: _, end: __, ...unit }: Unit): UnitSummary {
	return unit;
}

/** The unit that a block is shown in. */
export function unitOf(data: ManualBlocks, blockId: string): Unit | undefined {
	const index = data.at.get(blockId);
	if (index === undefined) return undefined;
	return data.units.findLast((unit) => unit.start <= index);
}

/** The manual's figures, each with its first sheet for a small picture of it. */
export function figureList(data: ManualBlocks): FigureSummary[] {
	return data.blocks.flatMap((block, i) => {
		const { annotation } = block as unknown as Block<FigureData>;
		if (annotation.type !== 'figure') return [];
		const sheet = data.blocks
			.slice(i + 1, i + 3)
			.find((b) => b.annotation.type === 'figure_sheet' && b.annotation.parent_id === annotation.block_id) as unknown as Block<SheetData> | undefined;
		return [
			{
				id: annotation.block_id,
				figure: annotation.data.figure,
				title: annotation.data.title,
				sheets: annotation.data.sheets,
				page: annotation.anchor.page,
				image: sheet?.annotation.data.image ?? null,
				viewBox: sheet?.annotation.data.view_box ?? null,
				crop: sheet
					? drawingCrop(
							sheet.annotation.data.image,
							sheet.annotation.data.view_box,
							sheet.annotation.anchor.bbox
						)
					: null,
				unit: unitOf(data, annotation.block_id)?.key ?? ''
			}
		];
	});
}

/** The nearest heading over a block, as printed: "2-1. Principles of static UPS systems". */
export function headingOver(data: ManualBlocks, blockId: string): string {
	let block = data.blocks[data.at.get(blockId) ?? -1];
	while (block) {
		const parent = block.annotation.parent_id;
		block = data.blocks[data.at.get(parent ?? '') ?? -1];
		if (block && isHeading(block) && !block.annotation.data.implied) return headingLabel(block);
	}
	return '';
}

/** The first unit worth opening: the manual's own first heading, after any front matter. */
export function firstUnit(data: ManualBlocks): Unit | undefined {
	return data.units.find((unit) => !unit.implied) ?? data.units[0];
}

const onSheet = (key: string | undefined) => key?.match(/^fig-(.+)\/sheet-(\d+)(\/|$)/);

/**
 * Where the app shows a block: a drawing or a part in the figure view, anything else at its place
 * in the reader.
 */
export function blockHref(data: ManualBlocks, blockId: string): string | null {
	const index = data.at.get(blockId);
	if (index === undefined) return null;
	const { type, key, data: facts, links, anchor } = data.blocks[index].annotation;
	if (type === 'figure' && typeof facts.figure === 'string') {
		return figureHref(data.manualId, facts.figure);
	}
	if (type === 'figure_sheet' || type === 'callout') {
		const sheet = onSheet(key);
		if (sheet) return figureHref(data.manualId, sheet[1], Number(sheet[2]));
	}
	if (type === 'part_row' && typeof facts.figure === 'string' && facts.figure !== 'BULK') {
		return `${figureHref(data.manualId, facts.figure, partSheet(data, links))}?part=${blockId}`;
	}
	if (type === 'toc_entry' || type === 'index_entry') {
		const target = links.find((link) => link.target)?.target;
		const href = target && target !== blockId ? blockHref(data, target) : null;
		if (href) return href;
		// The reader leaves out the printed contents, so a line that leads nowhere is shown on its page.
		if (type === 'toc_entry') return sourcePageHref(data.manualId, anchor.page, blockId);
	}
	const unit = unitOf(data, blockId);
	if (!unit) return null;
	// A grouping that the unit's heading replaces comes before it, and is not drawn.
	const top = index <= data.at.get(unit.id)!;
	return readHref(data.manualId, unit.key, top ? undefined : blockId);
}

/** The sheets of a figure that have a callout for each item number. */
export function itemSheets(data: ManualBlocks, figureId: string): Record<string, number[]> {
	const items: Record<string, number[]> = {};
	const start = data.at.get(figureId);
	if (start === undefined) return items;
	for (let i = start + 1; i < data.blocks.length; i++) {
		const { type, key, data: facts } = data.blocks[i].annotation;
		if (type === 'figure') break;
		const sheet = type === 'callout' && Number(onSheet(key)?.[2]);
		if (!sheet || typeof facts.item !== 'string') continue;
		const sheets = (items[facts.item] ??= []);
		if (!sheets.includes(sheet)) sheets.push(sheet);
	}
	return items;
}

/** The sheet of a figure that points at a part, or the first when none does. */
function partSheet(data: ManualBlocks, links: Block['annotation']['links']): number {
	for (const link of links) {
		if (link.type !== 'callout' || !link.target) continue;
		const callout = data.blocks[data.at.get(link.target) ?? -1];
		const sheet = onSheet(callout?.annotation.key);
		if (sheet) return Number(sheet[2]);
	}
	return 1;
}

/** The places on the manual's pages that a block was read from. */
export function regions({ annotation }: Block): SourceRegion[] {
	return [annotation.anchor, ...(annotation.continued ?? [])].map(({ page, bbox }) => ({
		page,
		bbox
	}));
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');

export function partLine(data: ManualBlocks, block: Block): PartLine {
	const { annotation, content } = block as unknown as Block<PartRowData>;
	return {
		id: annotation.block_id,
		manualId: data.manualId,
		figure: annotation.data.figure ?? '',
		smr: annotation.data.smr,
		item: annotation.data.item,
		indent: annotation.data.indent,
		partNumber: annotation.data.part_number,
		cagec: annotation.data.cagec,
		nsns: annotation.data.nsns,
		quantity: annotation.data.quantity,
		description: content?.fields?.description ?? content?.text ?? '',
		notes: content?.fields?.notes ?? [],
		usableOn: annotation.data.usable_on ?? [],
		href: partHref(annotation.data.part_number),
		inFigure:
			annotation.data.figure && annotation.data.figure !== 'BULK'
				? blockHref(data, annotation.block_id)
				: null,
		...assemblies(data).places.get(annotation.block_id)!,
		hint: smrHint(annotation.data.smr),
		source: regions(block)
	};
}

/** Turns a unit's blocks into what the reader draws, in reading order. */
export function unitNodes(data: ManualBlocks, unit: Unit): ReaderNode[] {
	const { blocks } = data;
	const root = blocks[data.at.get(unit.id)!];
	const rootLevel = typeof root.annotation.data.level === 'number' ? root.annotation.data.level : 1;
	const nodes: ReaderNode[] = [];

	/** Whether `block` is somewhere under the block with this id. */
	const under = (block: Block, ancestor: string) => {
		for (let parent = block.annotation.parent_id; parent;) {
			if (parent === ancestor) return true;
			parent = blocks[data.at.get(parent) ?? -1]?.annotation.parent_id ?? null;
		}
		return false;
	};
	/** How many blocks of the same type a block sits under, for indenting rows and paragraphs. */
	const nesting = (block: Block, until: string) => {
		let depth = 0;
		for (let parent = block.annotation.parent_id; parent && parent !== until;) {
			depth++;
			parent = blocks[data.at.get(parent) ?? -1]?.annotation.parent_id ?? null;
		}
		return depth;
	};

	/** Blocks that are drawn with the table, figure, list or index that they belong to. */
	const drawn = new Set<Block>();
	/**
	 * All that is under a block. It need not follow the block directly: a table that runs over a
	 * page can have the text beside it in between.
	 */
	const inside = (i: number) => {
		const found = blocks
			.slice(i + 1, unit.end)
			.filter((block) => under(block, blocks[i].annotation.block_id));
		for (const block of found) drawn.add(block);
		return found;
	};

	for (let i = unit.start; i < unit.end; i++) {
		const block = blocks[i];
		if (drawn.has(block)) continue;
		const { annotation, content } = block;
		const facts = annotation.data;
		const base = { id: annotation.block_id, source: facts.implied ? [] : regions(block) };
		switch (annotation.type) {
			case 'toc_entry':
			case 'callout':
			case 'figure_sheet':
			case 'part_row':
			case 'index_entry':
			case 'table_row':
				// The app has its own contents, and the rest are drawn with the block they belong to.
				break;
			case 'section':
			case 'index': {
				if (annotation.type === 'index') {
					const entries = [];
					for (const { annotation: entry } of inside(i)) {
						if (entry.type !== 'index_entry') continue;
						const refs = Array.isArray(entry.data.refs) ? entry.data.refs : [];
						entries.push({
							id: entry.block_id,
							number: text(entry.data.nsn) || text(entry.data.part_number),
							refs: refs.map((ref: { figure?: string; item?: string }, n: number) => {
								const target = entry.links[n]?.target;
								return {
									label: `Fig. ${ref.figure}, item ${ref.item}`,
									href: target ? blockHref(data, target) : null
								};
							})
						});
					}
					nodes.push({ ...base, kind: 'heading', level: 1, eyebrow: '', text: unit.title });
					nodes.push({
						...base,
						id: `${annotation.block_id}-entries`,
						kind: 'index',
						by: entries[0] && /^\d{4}-\d\d-/.test(entries[0].number) ? 'Stock number' : 'Part number',
						entries
					});
					break;
				}
				const isRoot = annotation.block_id === unit.id;
				const own = typeof facts.level === 'number' ? facts.level : rootLevel + 1;
				const { eyebrow, title } = isRoot ? unit : { eyebrow: '', title: headingLabel(block) };
				// A grouping that only holds other units says nothing itself.
				if (!isRoot && facts.implied) break;
				nodes.push({
					...base,
					kind: 'heading',
					level: isRoot ? 1 : Math.min(Math.max(own - rootLevel + 1, 2), 4),
					eyebrow,
					text: title
				});
				break;
			}
			case 'notice':
				nodes.push({
					...base,
					kind: 'notice',
					severity: text(facts.severity) || 'note',
					text: content?.text ?? ''
				});
				break;
			case 'table': {
				const rows = [];
				for (const row of inside(i)) {
					const isNotice = row.annotation.type === 'notice';
					rows.push({
						id: row.annotation.block_id,
						kind: isNotice ? 'notice' : text(row.annotation.data.kind) || 'row',
						depth: nesting(row, annotation.block_id),
						cells: isNotice
							? [row.content?.text ?? '']
							: (row.content?.fields?.cells ?? [row.content?.text ?? '']),
						severity: isNotice ? text(row.annotation.data.severity) || 'note' : undefined,
						source: regions(row)
					});
				}
				nodes.push({
					...base,
					kind: 'table',
					number: text(facts.table),
					title: text(facts.title),
					rows
				});
				break;
			}
			case 'figure': {
				const sheets = [];
				let callouts = 0;
				for (const found of inside(i)) {
					const inner = found.annotation as unknown as Block<SheetData>['annotation'];
					if (inner.type === 'callout') callouts++;
					if (inner.type === 'figure_sheet') {
						sheets.push({
							sheet: inner.data.sheet,
							image: inner.data.image,
							viewBox: inner.data.view_box,
							crop: drawingCrop(inner.data.image, inner.data.view_box, inner.anchor.bbox),
							href: figureHref(data.manualId, inner.data.figure, inner.data.sheet)
						});
					}
				}
				nodes.push({
					...base,
					kind: 'figure',
					figure: text(facts.figure),
					title: text(facts.title),
					href: figureHref(data.manualId, text(facts.figure)),
					callouts,
					sheets
				});
				break;
			}
			case 'parts_list': {
				const rows: PartLine[] = [];
				for (const row of inside(i)) {
					if (row.annotation.type === 'part_row') rows.push(partLine(data, row));
				}
				const figure = text(facts.figure);
				nodes.push({
					...base,
					kind: 'parts',
					figure,
					title: text(facts.title),
					href: figure && figure !== 'BULK' ? figureHref(data.manualId, figure) : '',
					rows
				});
				break;
			}
			case 'form':
				nodes.push({ ...base, kind: 'form', text: content?.text ?? '' });
				break;
			default: {
				const words = content?.text ?? '';
				if (!words.trim()) break;
				const marker = text(facts.marker);
				const term = text(facts.term);
				const refs: Reference[] = annotation.links
					.filter((link) => link.type === 'reference' && link.ref)
					.map((link) => ({
						ref: link.ref!,
						href: link.target ? blockHref(data, link.target) : null
					}));
				nodes.push({
					...base,
					kind: 'para',
					depth: typeof facts.level === 'number' ? facts.level : 0,
					marker,
					text: term
						? words.includes('\n')
							? words.slice(words.indexOf('\n') + 1)
							: ''
						: marker && words.startsWith(marker)
							? words.slice(marker.length).trimStart()
							: words,
					emphasis: facts.emphasis === true,
					term: term ? words.split('\n')[0] : '',
					grid: facts.columns === true ? words.split('\n').map((line) => line.split(' | ')) : null,
					refs
				});
			}
		}
	}
	return nodes;
}
