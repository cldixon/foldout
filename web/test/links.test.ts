import { describe, expect, test } from 'vitest';
import { blockHref, blockName, fileHref } from '#lib/blocks.ts';
import { drawingCrop } from '#lib/figures.ts';
import {
	familyLabel,
	headingText,
	manualTabs,
	partHref,
	plural,
	readHref,
	searchHref,
	sourcePageHref
} from '#lib/manual.ts';
import { block, bundles } from './bundles.ts';

const manual = (id: string) => bundles.find((b) => b.manual.id === id)!.manual;

describe('addresses', () => {
	test('part numbers with slashes and spaces stay in one piece', () => {
		expect(partHref('1/0SGT')).toBe('/parts/1%2F0SGT');
		expect(partHref('A B#1')).toBe('/parts/A%20B%231');
	});

	test('files keep their folders', () => {
		expect(fileHref('m', 'pages/0001.webp')).toBe('/manuals/m/files/pages/0001.webp');
	});

	test('a block is added only when there is one', () => {
		expect(readHref('m', 'chapter-1')).toBe('/manuals/m/read/chapter-1');
		expect(readHref('m', 'chapter-1', 'b')).toBe('/manuals/m/read/chapter-1#b');
		expect(sourcePageHref('m', 3)).toBe('/manuals/m/source/3');
		expect(sourcePageHref('m', 3, 'b')).toBe('/manuals/m/source/3?block=b');
		expect(blockHref('b')).toBe('/blocks/b');
	});

	test('a search keeps every character that was typed', () => {
		const url = new URL(searchHref('"oil & fuel" +50%', 'm'), 'http://x');
		expect(url.pathname).toBe('/search');
		expect(url.searchParams.get('q')).toBe('"oil & fuel" +50%');
		expect(url.searchParams.get('manual')).toBe('m');
		expect(searchHref('oil')).toBe('/search?q=oil');
	});
});

describe('names', () => {
	test.each([
		['part_row', { part_number: '88-21210' }, '', '88-21210'],
		['figure', { figure: '3', title: 'Cables' }, '', 'Figure 3. Cables'],
		['figure_sheet', { figure: '3', sheet: 1, sheets: 2 }, '', 'Figure 3, sheet 1 of 2'],
		['parts_list', { figure: '3' }, '', 'Parts list for figure 3'],
		['table', { table: '2-1', title: 'Loads' }, '', 'Table 2-1. Loads'],
		['section', {}, 'SECTION  I.\nGENERAL ____', 'SECTION I. GENERAL'],
		['section', { title: 'Front matter' }, '', 'Front matter'],
		['toc_entry', { number: '2', title: 'Design' }, '', '2 Design'],
		['notice', { severity: 'warning' }, 'WARNING!', 'Warning'],
		['callout', {}, '7', 'Callout 7'],
		['table_row', {}, '', 'Table row']
	])('%s %j', (type, data, text, name) => {
		const { annotation, content } = block(type, 'k', null, text, data);
		expect(blockName(annotation, content)).toBe(name);
	});

	test('a long name is cut', () => {
		const { annotation, content } = block('paragraph', 'k', null, 'word '.repeat(50));
		const name = blockName(annotation, content);
		expect(name).toHaveLength(90);
		expect(name.endsWith('…')).toBe(true);
	});

	test('headings lose the line that is printed after them', () => {
		expect(headingText(' 1. NAME\n______ ')).toBe('1. NAME');
		expect(headingText(undefined)).toBe('');
	});

	test('numbers of things', () => {
		expect(plural(1, 'part')).toBe('1 part');
		expect(plural(1593, 'part')).toBe('1,593 parts');
		expect(plural(0, 'entry', 'entries')).toBe('0 entries');
	});
});

test('a manual has only the tabs it has data for', () => {
	const tabs = (id: string) => manualTabs(manual(id)).map((t) => t.tab);
	expect(tabs('tm-9-6115-672-24p')).toEqual(['cover', 'read', 'figures', 'parts', 'details']);
	expect(tabs('tm-5-693')).toEqual(['cover', 'read', 'figures', 'details']);
	expect(familyLabel(manual('tm-9-6115-672-24p'))).toBe('Parts catalog');
	expect(familyLabel(manual('tm-5-693'))).toBe('Technical manual');
});

describe('drawingCrop', () => {
	const page: [number, number, number, number] = [0, 0, 600, 800];

	test('a scan is already cut', () => {
		expect(drawingCrop('figures/1.webp', page, [100, 100, 200, 200])).toEqual(page);
		expect(drawingCrop(null, page, [100, 100, 200, 200])).toEqual(page);
	});

	test('a vector drawing is cut to itself and what points into it, inside the page', () => {
		const crop = drawingCrop('figures/1.svg', page, [100, 100, 200, 200], [[5, 150, 20, 160]]);
		expect(crop).toEqual([0, 90, 210, 210]);
	});

	test('a drawing with no size shows the whole page', () => {
		expect(drawingCrop('figures/1.svg', page, [900, 900, 900, 900])).toEqual(page);
	});
});
