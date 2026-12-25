import { expect, test } from 'vitest';
import { pack, unpack } from '#lib/link.ts';
import {
	decodeRound,
	encodeRound,
	progressOf,
	progressText,
	readMarks,
	readRound,
	type SentRound
} from '#lib/rounds.ts';

const id = (n: number) => `blk_${n.toString(16).padStart(20, '0')}`;

const round: SentRound = {
	manualId: 'tm-1',
	manual: 'Generator upkeep',
	revision: '1 May 2001',
	about: 'Every week',
	machine: 'Generator 1 — Süd',
	by: 'A. Tester',
	at: 1_700_000_000_000,
	checks: [
		{ id: id(1), text: 'Check the oil.', state: 'ok', note: '' },
		{ id: id(2), text: 'Check for leaks.', state: 'problem', note: 'Drips at the pump\nSince Monday' },
		{ id: id(3), text: 'Check the belt.', state: '', note: '' }
	]
};

test('a round comes back whole from its link', () => {
	const link = encodeRound(round);
	expect(link).toMatch(/^[A-Za-z0-9_-]+$/);
	expect(decodeRound(link)).toEqual(round);
});

test('a link that is cut short or made up is refused', () => {
	const link = encodeRound(round);
	for (let end = 0; end < link.length; end += 7) expect(decodeRound(link.slice(0, end))).toBeNull();
	for (const bad of ['', '%', pack(null), pack({}), pack([1]), 'A'.repeat(600_000)]) {
		expect(decodeRound(bad)).toBeNull();
	}
});

test('one bad check makes the whole link bad, so that no problem goes missing unseen', () => {
	const edits: ((packed: any) => void)[] = [
		(p) => (p[1] = '../admin'),
		(p) => (p[8] = []),
		(p) => (p[8][1] = null),
		(p) => (p[8][1][0] = '../../evil'),
		(p) => (p[8][1][1] = ''),
		(p) => (p[8][1][2] = 3),
		(p) => (p[8][1][2] = 'problem')
	];
	for (const edit of edits) {
		const packed = unpack(encodeRound(round));
		edit(packed);
		expect(decodeRound(pack(packed)), String(edit)).toBeNull();
	}
});

test('ticks from before there were problems are still ticks', () => {
	expect(readMarks([id(1)])).toEqual({ [id(1)]: { state: 'ok', note: '' } });
	expect(
		readMarks({ a: { state: 'problem', note: 'Leaks ' }, b: { state: 'x' }, c: null, d: { note: 'n' } })
	).toEqual({ a: { state: 'problem', note: 'Leaks ' }, d: { state: '', note: 'n' } });
	for (const bad of [null, 'x', 4]) expect(readMarks(bad)).toEqual({});
});

test('progress counts the checks of this list, and a note alone is not a check', () => {
	const marks = readMarks({
		a: { state: 'ok' },
		b: { state: 'problem' },
		c: { note: 'Later' },
		elsewhere: { state: 'problem' }
	});
	const progress = progressOf(['a', 'b', 'c', 'd'], marks);
	expect(progress).toEqual({ total: 4, checked: 2, problems: 1 });
	expect(progressText(progress)).toBe('2 of 4 checked, 1 problem');
	expect(progressText({ total: 4, checked: 1, problems: 0 })).toBe('1 of 4 checked');
});

test('a stored round leads only to a manual on this site', () => {
	const stored = { href: '/manuals/tm-1/schedule?every=week', manualId: 'tm-1', tasks: [id(1), 'x'] };
	expect(readRound(stored)).toMatchObject({ href: stored.href, tasks: [id(1)], machine: '', at: 0 });
	for (const href of ['javascript:alert(1)', '//evil.test', undefined]) {
		expect(readRound({ ...stored, href })).toBeNull();
	}
});
