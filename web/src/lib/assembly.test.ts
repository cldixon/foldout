import { expect, mock, test } from 'bun:test';
import type { Block, PartRowData } from './types.ts';

mock.module('$app/paths', () => ({ resolve: (path: string) => path }));
const { assemblyPlaces, awayFromAssembly } = await import('./assembly.ts');

const row = (id: string, indent: number, parents: string[], usable_on?: string[]) =>
	({
		annotation: {
			block_id: id,
			links: parents.map((target) => ({ type: 'component_of', target })),
			data: { item: id, indent, part_number: `P-${id}`, usable_on }
		},
		content: null
	}) as unknown as Block<PartRowData>;

const rows = [
	row('a50', 0, [], ['LTV']),
	row('a400', 0, [], ['LTW']),
	row('both', 1, ['a50', 'a400']),
	row('one', 1, ['a50', 'a400'], ['LTV'])
];

test('a part for one model is only in the assembly for that model', () => {
	const places = assemblyPlaces('m', rows);
	expect(places.get('both')!.partOf.map((p) => p.id)).toEqual(['a50', 'a400']);
	expect(places.get('one')!.partOf.map((p) => p.id)).toEqual(['a50']);
	expect(places.get('a50')!.assembly).toBe(true);
	expect(places.get('one')!.assembly).toBe(false);
});

test('the first part away from its assembly names it for the others', () => {
	const partOf = [{ id: 'a', partNumber: 'P-a' }];
	const parts = ['1', '2', '3'].map((id) => ({ id, partOf }));
	expect([...awayFromAssembly(parts)]).toEqual(['1']);
	expect([...awayFromAssembly([{ id: 'a', partOf: [] }, ...parts])]).toEqual([]);
});
