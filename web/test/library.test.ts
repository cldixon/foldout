import { beforeAll, describe, expect, test } from 'vitest';
import {
	blockHref,
	figureList,
	firstUnit,
	headingOver,
	manualBlocks,
	unitNodes,
	unitOf,
	type ManualBlocks
} from '#lib/server/library.ts';
import type { Block, ReaderNode } from '#lib/types.ts';
import { block, blocksApi, bundles, newManual } from './bundles.ts';

const load = (blocks: Block[]) => manualBlocks(blocksApi(blocks).fetch, newManual());

describe('loading a manual', () => {
	const paragraphs = (n: number) =>
		Array.from({ length: n }, (_, i) => block('paragraph', `p${i}`, null, 'words'));

	test.each([0, 1, 1999, 2000, 2001, 4000, 4500])('reads all of %i blocks once', async (n) => {
		for (const counted of [0, n, n + 2500]) {
			const manual = { ...newManual(), document: { block_counts: { paragraph: counted } } };
			const { fetch } = blocksApi(paragraphs(n));
			const { blocks, at } = await manualBlocks(fetch, manual);
			expect(blocks.length).toBe(n);
			expect(at.size).toBe(n);
		}
	});

	test('keeps a manual until it is loaded again', async () => {
		const manual = newManual();
		const { fetch, asked } = blocksApi(paragraphs(3));
		await manualBlocks(fetch, manual);
		await manualBlocks(fetch, manual);
		expect(asked).toHaveLength(1);
		await manualBlocks(fetch, { ...manual, ingested_at: 'second' });
		expect(asked).toHaveLength(2);
	});

	test('does not keep a failure', async () => {
		const manual = newManual();
		const down = (async () => new Response('', { status: 500 })) as unknown as typeof fetch;
		await expect(manualBlocks(down, manual)).rejects.toMatchObject({ status: 502 });
		expect((await manualBlocks(blocksApi(paragraphs(3)).fetch, manual)).blocks).toHaveLength(3);
	});

	test('forgets the manual that was read longest ago', async () => {
		const first = newManual();
		const { fetch, asked } = blocksApi([]);
		await manualBlocks(fetch, first);
		for (let i = 0; i < 12; i++) await manualBlocks(fetch, newManual());
		const before = asked.length;
		await manualBlocks(fetch, first);
		expect(asked.length).toBe(before + 1);
	});
});

describe('units', () => {
	const front = block('section', 'front', null, '', { implied: true, title: 'Front matter' });
	const parts = block('section', 'parts', null, '', { implied: true, title: 'Repair parts list' });
	const group1 = block('section', 'group-01', parts, 'GROUP 01 ENGINE');
	const group2 = block('section', 'group-02', parts, 'GROUP 02 FUEL');

	test('a grouping that the parser named gives way to the headings in it', async () => {
		const data = await load([
			front,
			block('paragraph', 'p', front, 'Read this first.'),
			parts,
			group1,
			group2
		]);
		expect(data.units.map((u) => [u.key, u.start, u.end])).toEqual([
			['front', 0, 2],
			['group-01', 2, 4],
			['group-02', 4, 5]
		]);
		expect(data.units[1]).toMatchObject({ eyebrow: 'GROUP 01', title: 'ENGINE', implied: false });
		expect(firstUnit(data)?.key).toBe('group-01');
	});

	test('a grouping with words of its own keeps them', async () => {
		const data = await load([parts, block('paragraph', 'p', parts, 'How to order.'), group1]);
		expect(data.units.map((u) => u.key)).toEqual(['parts', 'group-01']);
	});
});

describe('reader nodes', () => {
	const chapter = block('section', 'chapter-1', null, 'CHAPTER 1 PUMPS', { title: 'PUMPS', level: 1 });
	const nodes = async (...blocks: Block[]) => {
		const data = await load([chapter, ...blocks]);
		return unitNodes(data, data.units[0]).slice(1);
	};

	test('a paragraph is shown without its marker, and its references are links', async () => {
		const table = block('table', 'table-1-1', chapter, '', { table: '1-1', title: 'Loads' });
		const links = [
			{ type: 'reference', target: 'table-1-1', ref: 'table 1-1' },
			{ type: 'reference', target: null, ref: 'figure 9-9' }
		];
		const [para] = await nodes(
			block('paragraph', 'a', chapter, 'a. See table 1-1.', { marker: 'a.', level: 1 }, links),
			table
		);
		expect(para).toMatchObject({ kind: 'para', marker: 'a.', text: 'See table 1-1.', depth: 1 });
		const refs = (para as Extract<ReaderNode, { kind: 'para' }>).refs;
		expect(refs[0].href).toMatch(/\/read\/chapter-1#table-1-1$/);
		expect(refs[1].href).toBeNull();
	});

	test('a warning in a table stays between its rows', async () => {
		const table = block('table', 't', chapter, '', { table: '1-1', title: 'Loads' });
		const task = block('table_row', 'r1', table, 'Clean', { kind: 'row' });
		const [node, after] = await nodes(
			table,
			task,
			block('notice', 'w', table, 'Lock out.', { severity: 'danger' }),
			block('table_row', 'r2', task, 'Filter', { kind: 'row' }),
			block('paragraph', 'p', chapter, 'After the table.')
		);
		const { rows } = node as Extract<ReaderNode, { kind: 'table' }>;
		expect(rows.map((r) => [r.kind, r.depth, r.cells[0], r.severity])).toEqual([
			['row', 0, 'Clean', undefined],
			['notice', 0, 'Lock out.', 'danger'],
			['row', 1, 'Filter', undefined]
		]);
		expect(after).toMatchObject({ kind: 'para', text: 'After the table.' });
	});

	test('a table that goes on after other text keeps all its rows', async () => {
		const table = block('table', 't', chapter, '', { table: '24-1', title: 'Checks' });
		const drawn = await nodes(
			table,
			block('table_row', 'r1', table, 'Before', { kind: 'row' }),
			block('paragraph', 'p', chapter, 'Text beside the table.'),
			block('table_row', 'r2', table, 'After', { kind: 'row' }),
			block('notice', 'w', table, 'Lock out.', { severity: 'danger' })
		);
		expect(drawn.map((node) => node.kind)).toEqual(['table', 'para']);
		const { rows } = drawn[0] as Extract<ReaderNode, { kind: 'table' }>;
		expect(rows.map((r) => r.id)).toEqual(['r1', 'r2', 'w']);
	});

	test('a definition is split into its term and meaning', async () => {
		const [node] = await nodes(block('paragraph', 'd', chapter, 'UPS\nA power supply.', { term: 'UPS' }));
		expect(node).toMatchObject({ term: 'UPS', text: 'A power supply.' });
	});
});

// What must hold for any manual, on the ones that the library serves.
describe.each(bundles)('$manual.id', ({ manual, blocks }) => {
	let data: ManualBlocks;
	const all = () => data.units.flatMap((unit) => unitNodes(data, unit).map((node) => ({ unit, node })));
	beforeAll(async () => {
		data = await manualBlocks(blocksApi(blocks).fetch, { ...manual, ...newManual(), id: manual.id });
	});

	test('its units hold every block once, and each has a title', () => {
		expect(data.units[0].start).toBe(0);
		data.units.forEach((unit, i) => {
			expect(unit.end).toBe(data.units[i + 1]?.start ?? blocks.length);
			expect(unit.end).toBeGreaterThan(unit.start);
			expect(unit.title).not.toBe('');
		});
		expect(new Set(data.units.map((u) => u.key)).size).toBe(data.units.length);
	});

	test('every block has an address that exists', () => {
		const units = new Set(data.units.map((u) => u.key));
		const figures = new Set(figureList(data).map((f) => f.figure));
		const drawn = new Set(shownIds(all().map(({ node }) => node)));
		const broken = blocks.flatMap(({ annotation }) => {
			const href = blockHref(data, annotation.block_id);
			const read = href?.match(/^\/manuals\/[^/]+\/read\/([^#]+)(?:#(.+))?$/);
			const source = annotation.type === 'toc_entry' && href?.match(/\/source\/\d+\?block=/);
			const figure = href?.match(/^\/manuals\/[^/]+\/figures\/([^/]+)\/(\d+)/);
			const fine = read
				? units.has(decodeURIComponent(read[1])) && (!read[2] || drawn.has(read[2]))
				: source || (figure && figures.has(decodeURIComponent(figure[1])));
			return fine ? [] : [`${annotation.type} ${annotation.key}: ${href}`];
		});
		expect(broken).toEqual([]);
	});

	test('the reader shows every warning and every passage', () => {
		const drawn = new Set(shownIds(all().map(({ node }) => node)));
		const lost = blocks.filter(
			({ annotation, content }) =>
				['notice', 'paragraph', 'table_row', 'part_row', 'form'].includes(annotation.type) &&
				content?.text.trim() &&
				!drawn.has(annotation.block_id)
		);
		expect(lost.map((b) => b.annotation.key)).toEqual([]);
	});

	test('no id is drawn twice in a unit', () => {
		for (const unit of data.units) {
			const ids = shownIds(unitNodes(data, unit));
			expect(new Set(ids).size, unit.key).toBe(ids.length);
		}
	});

	test('a warning under a heading comes after that heading', () => {
		for (const { annotation } of blocks.filter((b) => b.annotation.type === 'notice')) {
			expect(headingOver(data, annotation.block_id), annotation.key).not.toBe('');
			expect(unitOf(data, annotation.block_id)).toBeDefined();
		}
	});
});

function shownIds(nodes: ReaderNode[]): string[] {
	return nodes.flatMap((node) => [
		node.id,
		...(node.kind === 'table' || node.kind === 'parts' ? node.rows.map((row) => row.id) : []),
		...(node.kind === 'index' ? node.entries.map((entry) => entry.id) : [])
	]);
}
