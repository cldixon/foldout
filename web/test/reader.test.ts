import { describe, expect, test } from 'vitest';
import { noticeText, withReferences } from '#lib/reader.ts';

describe('withReferences', () => {
	const refs = [
		{ ref: 'figure 2-1', href: '/a' },
		{ ref: 'figure 2-14', href: '/b' },
		{ ref: 'paragraph 3(a)', href: null }
	];
	const found = (text: string) =>
		withReferences(text, refs).flatMap((part) => (part.ref ? [[part.text, part.ref.href]] : []));

	test('finds the reference that is meant, not a shorter one', () => {
		expect(found('See Figure 2-14 and figure 2-1.')).toEqual([
			['Figure 2-14', '/b'],
			['figure 2-1', '/a']
		]);
	});

	test('leaves a longer number that nothing refers to', () => {
		expect(found('See figure 2-1-3 and figure 2-1a.')).toEqual([]);
	});

	test('finds references over a line break and with brackets', () => {
		expect(found('see figure\n2-1 or paragraph 3(a)')).toEqual([
			['figure\n2-1', '/a'],
			['paragraph 3(a)', null]
		]);
	});

	test('never loses text', () => {
		for (const text of ['', 'figure 2-1', 'a figure 2-1 b figure 2-1', 'none']) {
			expect(withReferences(text, refs).map((part) => part.text).join('')).toBe(text);
			expect(withReferences(text, []).map((part) => part.text).join('')).toBe(text);
		}
	});
});

describe('noticeText', () => {
	test('drops the label that is printed over a warning', () => {
		expect(noticeText('WARNING!\nLOCK OUT\nTHE ENGINE.', 'warning')).toBe('LOCK OUT THE ENGINE.');
	});

	test('keeps words that only start like a label', () => {
		expect(noticeText('Warning lights are red.', 'warning')).toBe('Warning lights are red.');
		expect(noticeText('NOTE\nKeep it dry.', 'warning')).toBe('NOTE Keep it dry.');
		expect(noticeText('WARNING!', 'warning')).toBe('WARNING!');
	});
});
