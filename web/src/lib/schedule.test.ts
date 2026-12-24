/// <reference types="bun" />
import { expect, test } from 'bun:test';
import { asPrinted, readFrequency } from './schedule';

const key = (printed: string) => readFrequency(printed).interval.key;

test('the short forms for hours, days, weeks, months and years are read', () => {
	const forms: Record<string, string> = {
		hr: 'hour',
		'8 hrs': '8-hours',
		shift: 'shift',
		day: 'day',
		week: 'week',
		'2 wks': '2-weeks',
		mo: 'month',
		'3 mo': '3-months',
		'3 mos': '3-months',
		'6 mos': '6-months',
		yr: 'year',
		'5yr': '5-years',
		'5 yrs': '5-years'
	};
	for (const [printed, expected] of Object.entries(forms)) expect(key(printed)).toBe(expected);
	expect(readFrequency('6 mos').label).toBe('Every 6 months');
	expect(readFrequency('mo').label).toBe('Every month');
});

test('a day or more of hours is time that the machine has run', () => {
	expect(readFrequency('8K hrs').interval.label).toBe('At 8,000 operating hours');
	expect(key('250 hrs')).toBe('250-operating-hours');
	expect(key('600 op hrs')).toBe('600-operating-hours');
	expect(key('8 op hrs')).toBe('8-operating-hours');
});

test('as required and per manufacturer have groups of their own', () => {
	for (const printed of ['as req’d', "as req'd", 'as required']) {
		expect(key(printed)).toBe('as-required');
	}
	expect(key('per mfg')).toBe('per-manufacturer');
});

test('footnote marks do not change the interval', () => {
	expect(readFrequency('1K hrs^5')).toMatchObject({
		interval: { key: '1000-operating-hours' },
		notes: ['5']
	});
	expect(readFrequency('week^1')).toMatchObject({ interval: { key: 'week' }, notes: ['1'] });
});

test('of two limits, the calendar one places the task and both are said', () => {
	expect(readFrequency('mo/250 hrs')).toMatchObject({
		interval: { key: 'month' },
		label: 'Every month or at 250 operating hours'
	});
	expect(key('250 hrs/mo')).toBe('month');
	expect(key('1K hrs/3 mos')).toBe('3-months');
	expect(readFrequency('2 wks/as req’d').label).toBe('Every 2 weeks or as required');
});

test('what could mean several things, or nothing known, is not guessed at', () => {
	for (const printed of ['2/yrs', '6/yrs', '3 yrs/5 yrs', '20 yrs/5 yrs', '0 mos', 'soon', '']) {
		expect(key(printed)).toBe('other');
	}
});

test('intervals go from the shortest to those without a length', () => {
	const inOrder = [
		'hr', '8 hrs', 'shift', 'day', 'week', '2 wks', 'mo', '3 mos', '4 mos', '6 mos', 'yr',
		'2 yrs', '10 yrs', '250 hrs', '600 op hrs', '8K hrs', 'as req’d', 'per mfg', '2/yrs'
	];
	const orders = inOrder.map((printed) => readFrequency(printed).interval.order);
	expect(orders).toEqual([...orders].sort((a, b) => a - b));
	expect(new Set(orders).size).toBe(orders.length);
});

test('text shows raised marks and degrees as the page does', () => {
	expect(asPrinted('yr^1')).toBe('yr¹');
	expect(asPrinted('not less than 40^oF\n(4^oC)')).toBe('not less than 40°F (4°C)');
});
