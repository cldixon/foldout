import { expect, test } from 'vitest';
import { byService, readSmr, smrHint } from '#lib/smr.ts';

test('a stocked part that is thrown away when it fails', () => {
	expect(readSmr('PAOZZ')).toEqual({
		code: 'PAOZZ',
		way: 'order',
		source: 'Stocked: order it by its stock number.',
		replace: 'Replaced at unit level or higher.',
		repair: 'Not repairable. Discard it when it fails.',
		unread: []
	});
});

test('who makes or assembles a part comes from the second letter', () => {
	expect(readSmr('MOOZZ')).toMatchObject({ way: 'make' });
	expect(readSmr('MOOZZ').source).toContain('made at unit level from bulk material');
	expect(readSmr('AFFFF')).toMatchObject({ way: 'assemble' });
	expect(readSmr('AFFFF').source).toContain('assembled at direct support or intermediate level');
});

test('the X codes do not all mean the same', () => {
	expect(readSmr('XAFZZ').way).toBe('order-above');
	expect(readSmr('XBOZZ').way).toBe('salvage');
	expect(readSmr('XCOFF').way).toBe('drawing');
	expect(readSmr('XDOZZ').way).toBe('not-stocked');
});

test('a code that stops early says only what it holds', () => {
	const two = readSmr('XB');
	expect(two.way).toBe('salvage');
	expect(two.replace).toBeNull();
	expect(two.repair).toBeNull();
	expect(two.unread).toEqual([
		'The code stops here: it does not say who replaces or repairs the part.'
	]);

	const four = readSmr('MOOO');
	expect(four.repair).toBe('Can be fully repaired at unit level or higher.');
	expect(four.unread).toEqual([
		'The code stops here: it does not say what to do with a failed part.'
	]);
});

test('letters without a known meaning are shown and not explained', () => {
	const odd = readSmr('QQ9ZZ');
	expect(odd).toMatchObject({ way: 'unknown', source: '', replace: null });
	expect(odd.unread).toEqual([
		'No meaning is known for “QQ” at its start.',
		'No meaning is known for “9” as its third letter.'
	]);
	// C is a level that can replace a part, but the catalog gives it no meaning for repair.
	expect(readSmr('PACCZ').unread).toEqual(['No meaning is known for “C” as its fourth letter.']);
	expect(readSmr('PAOZZ1').unread).toEqual(['No meaning is known for “1” at its end.']);
	expect(readSmr('').way).toBe('unknown');
});

test('services are named only when they differ', () => {
	const codes = { army: 'PAFZZ', air_force: 'PAOOO', usmc: 'PAFZZ' };
	expect(byService(codes, (m) => m.way)).toEqual([{ services: '', value: 'order' }]);
	expect(byService(codes, (m) => m.code)).toEqual([
		{ services: 'Army and Marine Corps', value: 'PAFZZ' },
		{ services: 'Air Force', value: 'PAOOO' }
	]);
	expect(byService({}, (m) => m.code)).toEqual([]);
});

test('a row has a hint only when the part is not simply ordered', () => {
	expect(smrHint({ army: 'PAOZZ', air_force: 'PAOOO', usmc: 'PAOZZ' })).toBe('');
	expect(smrHint({ army: 'XBOZZ', air_force: 'XB', usmc: 'XBOZZ' })).toBe(
		'Salvage, or order by part number'
	);
	expect(smrHint({ army: 'AFFFF', air_force: 'MOOO', usmc: 'MFFFF' })).toBe(
		'Made or assembled locally'
	);
	expect(smrHint({ army: 'XCOFF', air_force: 'PAOOO', usmc: 'PBOFF' })).toBe(
		'How to get it differs by service'
	);
	expect(smrHint(undefined)).toBe('');
});
