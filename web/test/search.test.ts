import { describe, expect, test } from 'vitest';
import { grouped, isMissing, isNumber, matchManuals, toResults } from '#lib/search.ts';
import { blockHref, manualBlocks } from '#lib/server/library.ts';
import { search } from '#lib/server/search.ts';
import type { Block, ClosePart, SearchHit } from '#lib/types.ts';
import { block, blocksApi, bundles, newManual } from './bundles.ts';

const hit = (found: Block, matched: SearchHit['matched'] = 'text'): SearchHit => ({
	...found,
	manual_title: 'Generator parts',
	snippet: [{ text: 'words', hit: true }],
	matched
});

describe('matchManuals', () => {
	const manuals = bundles.map((b) => b.manual);
	const ids = (q: string) => matchManuals(manuals, q).map((r) => r.href);

	test('finds a manual by its number, however it is punctuated', () => {
		for (const q of ['TM 5-693', 'tm5693', '5-693']) expect(ids(q)).toEqual(['/manuals/tm-5-693']);
	});

	test('finds a manual by its equipment', () => {
		expect(ids('MEP-806B')).toEqual(['/manuals/tm-9-6115-672-24p']);
	});

	test('needs every word', () => {
		expect(ids('tm 5-693 pancake')).toEqual([]);
		expect(ids('  ')).toEqual([]);
		expect(ids('?')).toEqual([]);
	});
});

describe('toResults', () => {
	const row = (key: string, data: object) =>
		hit(block('part_row', key, null, '', { figure: '3', item: '1', nsns: [], ...data }));

	test('a part listed in several places is one result', () => {
		const [part, ...others] = toResults([
			{ ...row('a', { part_number: '88-21210' }), listed: { times: 3, usable_on: null } },
			row('b', { part_number: '8821210', figure: '4' }),
			row('c', { part_number: '88-21210', figure: '5' })
		]);
		expect(others).toEqual([]);
		expect(part.kind).toBe('part');
		expect(part.title).toBe('88-21210');
		expect(part.where).toBe('Listed 3 times · Generator parts');
		expect(part.href).toBe('/parts/88-21210');
	});

	test('a part in one place says where', () => {
		const [part] = toResults([row('a', { part_number: 'X1', nsns: ['6150-01-414-9801'] })]);
		expect(part.where).toBe('Figure 3, item 1 · NSN 6150-01-414-9801 · Generator parts');
	});

	test('says which models a part is for, but only when it leaves some out', () => {
		const generator = bundles.find((b) => b.manual.id === 'tm-9-6115-672-24p')!.manual;
		const only = (...codes: string[]) => {
			const usable_on = codes.map((code) => ({ manual: generator.id, code }));
			const part = { ...row('a', { part_number: 'AVR400' }), listed: { times: 1, usable_on } };
			return toResults([part], 'voltage regulator', [generator])[0].only;
		};
		expect(only('LTW')).toEqual(['MEP-816B']);
		expect(only('LTV', 'LTW')).toBeUndefined();
		expect(only()).toBeUndefined();
	});

	test('only a whole number is exact', () => {
		const exact = (q: string) => toResults([row('a', { part_number: '88-21210' })], q)[0].exact;
		expect(exact('88 21210')).toBe(true);
		expect(exact('88-212')).toBe(false);
		expect(exact('voltage regulator')).toBe(false);
	});

	test('a stock number without a part number leads to the stock number', () => {
		const entry = hit(block('index_entry', 'i', null, '', { nsn: '6150-01-414-9801', refs: [] }));
		expect(toResults([entry], '6150014149801')[0].href).toBe('/parts/6150-01-414-9801');
	});

	test('a sheet or callout leads to its drawing', () => {
		const [sheet, ...others] = toResults([
			hit(block('figure_sheet', 'fig-2-1/sheet-2', null, 'Figure 2-1.  Box', { figure: '2-1' })),
			hit(block('callout', 'fig-2-1/sheet-2/callout-7', null, '7'))
		]);
		expect(others).toEqual([]);
		expect(sheet).toMatchObject({
			kind: 'figure',
			title: 'Figure 2-1. Box',
			href: '/manuals/m/figures/2-1/2'
		});
	});

	test('a line of the contents is folded into the heading it leads to', () => {
		const contents = block('toc_entry', 'toc', null, '', { number: '2', title: 'Design' }, [
			{ type: 'contents', target: 'chapter-2' }
		]);
		const results = toResults([hit(contents), hit(block('section', 'chapter-2', null, 'DESIGN'))]);
		expect(results).toHaveLength(1);
		expect(results[0]).toMatchObject({ kind: 'section', href: '/blocks/toc' });
	});

	test('passages keep their snippet and say what they are', () => {
		const results = toResults([
			hit(block('paragraph', 'p', null, 'words')),
			hit(block('notice', 'n', null, 'words', { severity: 'danger' })),
			hit(block('table_row', 'r', null, 'words'))
		]);
		expect(results.map((r) => r.title)).toEqual(['', 'Danger', 'Table row']);
		expect(results.every((r) => r.kind === 'text' && r.snippet.length === 1)).toBe(true);
	});

	test('groups come in a fixed order, without empty ones', () => {
		const results = toResults([
			hit(block('paragraph', 'p', null, 'words')),
			row('a', { part_number: 'X1' })
		]);
		expect(grouped(results).map((g) => g.kind)).toEqual(['part', 'text']);
	});
});

test('a contents line leads to its heading, or to its own page when that is withheld', async () => {
	const chapter = block('section', 'chapter-1', null, 'CHAPTER 1 OIL');
	const line = (target: string) =>
		block('toc_entry', `toc-${target}`, chapter, '', {}, [{ type: 'contents', target }]);
	const { fetch } = blocksApi([chapter, line('chapter-1'), line('withheld')]);
	const data = await manualBlocks(fetch, { ...newManual(), id: 'm' });
	expect(blockHref(data, 'toc-chapter-1')).toBe('/manuals/m/read/chapter-1');
	expect(blockHref(data, 'toc-withheld')).toBe('/manuals/m/source/1?block=toc-withheld');
});

describe('a number that is not there', () => {
	const part = hit(block('part_row', 'a', null, '', { part_number: '88-21961', nsns: [] }));

	test('is told apart from words', () => {
		for (const q of ['88 21962', '5930 01 376 2001', 'MS 24524-22', '96-23561']) {
			expect(isNumber(q), q).toBe(true);
		}
		for (const q of ['table 4-2', 'check oil every 250 hours', '806B', '"88 21962"', '']) {
			expect(isNumber(q), q).toBe(false);
		}
	});

	test('is missing when the hits only share some of its digits', () => {
		expect(isMissing([part], '88 21962')).toBe(true);
		expect(isMissing([], '88-21962')).toBe(true);
		expect(isMissing([part], '88-21961 96-23561')).toBe(false);
		expect(isMissing([{ ...part, matched: 'identifier_prefix' }], '88-219 61')).toBe(false);
	});

	const run = (close: () => Response) => {
		const fetch = (async (input: URL) =>
			input.pathname === '/v1/search'
				? Response.json([part])
				: close()) as unknown as typeof globalThis.fetch;
		return search(fetch, [], '88 21962', undefined, 10);
	};

	test('is said to be, with the parts one character off and no others', async () => {
		const near: ClosePart = { number: '88-21961', description: 'PANEL' };
		const found = await run(() => Response.json([near]));
		expect(found).toMatchObject({ results: [], missing: true });
		expect(found.close.map((r) => [r.title, r.href])).toEqual([['88-21961', '/parts/88-21961']]);
	});

	test('is still said to be when the close ones cannot be read', async () => {
		const found = await run(() => new Response('', { status: 500 }));
		expect(found).toEqual({ results: [], missing: true, close: [] });
	});
});

describe('search', () => {
	const chapter = block('section', 'chapter-1', null, 'CHAPTER 1 OIL');
	const inner = block('section', '1-1', chapter, '1-1. Oil level.');
	const passage = block('paragraph', 'p', inner, 'Check the oil.');

	/** An API with one manual, whose blocks can be made to fail. */
	const api = (id: string, blocks: Block[] | null) =>
		(async (input: URL) => {
			if (input.pathname === '/v1/search') {
				const found = structuredClone(passage);
				found.annotation.document_id = id;
				return Response.json([hit(found)]);
			}
			return blocks ? Response.json(blocks) : new Response('', { status: 500 });
		}) as unknown as typeof fetch;

	const run = (blocks: Block[] | null) => {
		const manual = { ...bundles[0].manual, ...newManual() };
		const fetch = api(manual.id, blocks);
		return search(fetch, [manual], 'oil', undefined, 10).then(({ results: [r] }) => ({ r, id: manual.id }));
	};

	test('says which heading a passage is under and leads to it', async () => {
		const { r, id } = await run([chapter, inner, passage]);
		expect(r.where).toBe('1-1. Oil level · Generator parts');
		expect(r.href).toBe(`/manuals/${id}/read/chapter-1#p`);
	});

	test('still answers when the manual cannot be read', async () => {
		const { r } = await run(null);
		expect(r.where).toBe('Generator parts');
		expect(r.href).toBe('/blocks/p');
	});
});
