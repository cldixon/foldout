import { expect, test } from 'vitest';
import {
	partFlags,
	csvName,
	decodeJob,
	encodeJob,
	jobBrief,
	jobCsv,
	misfit,
	partFrom,
	partFromBlock,
	placeLabel,
	readJob,
	readPart,
	readQuantity,
	smrText,
	type Job,
	type JobPart
} from '#lib/jobs.ts';
import type { ManualSummary } from '#lib/types.ts';

const id = (n: number) => `blk_${n.toString(16).padStart(20, '0')}`;
const address = (blockId: string) => `https://example.test/blocks/${blockId}`;

const part = (n: number, facts: Partial<JobPart> = {}): JobPart => ({
	id: id(n),
	manualId: 'tm-1',
	quantity: 1,
	partNumber: 'MS24524-22',
	description: 'SWITCH,TOGGLE',
	nsns: ['5930-00-655-4247'],
	cagec: '96906',
	figure: '5',
	item: '14',
	smr: 'PAOZZ (Army)',
	usableOn: [],
	page: 48,
	href: `/manuals/tm-1/figures/5/1?part=${id(n)}`,
	...facts
});

const job: Job = {
	id: 'abc123',
	title: 'Schütz tauschen — 控制箱',
	note: 'First line\nSecond line',
	model: 'MEP-806B',
	parts: [
		part(1),
		part(2, { partNumber: '96-23505', nsns: [], usableOn: ['LTW'], item: '6', quantity: 3 })
	],
	refs: [
		{ id: id(9), manualId: 'tm-2', kind: 'table', title: 'Table 3-1. Checks', page: 21, href: '/x' }
	],
	at: 5
};

const manual = (name: string, equipment?: ManualSummary['document']['equipment']) =>
	({ id: name, document: { title: `Manual ${name}`, equipment } }) as unknown as ManualSummary;
const manuals = [
	manual('tm-1', [
		{ model: 'MEP-806B', description: '', usable_on_code: 'LTV' },
		{ model: 'MEP-816B', description: '', usable_on_code: 'LTW' }
	]),
	manual('tm-2')
];

const pack = (value: unknown) =>
	Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
const unpack = (link: string) => JSON.parse(Buffer.from(link, 'base64url').toString());

test('a job comes back from its link, with only the places on this site left out', () => {
	const link = encodeJob(job);
	expect(link).toMatch(/^[A-Za-z0-9_-]+$/);
	const { id: _, at: __, ...rest } = job;
	expect(decodeJob(link)).toEqual({
		...rest,
		parts: job.parts.map((p) => ({ ...p, href: '' })),
		refs: job.refs.map((r) => ({ ...r, href: '' }))
	});
});

test('a link that is cut short, changed or made up is refused', () => {
	const link = encodeJob(job);
	for (let end = 0; end < link.length; end += 7) expect(decodeJob(link.slice(0, end))).toBeNull();
	for (const bad of ['', '%%%', 'null', pack('null'), pack('{}'), pack('[1]'), pack([2, '', '', '', [], [], []])]) {
		expect(decodeJob(bad)).toBeNull();
	}
	expect(decodeJob('A'.repeat(600_000))).toBeNull();
});

test('one bad row makes the whole link bad, so that no part goes missing unseen', () => {
	const edits: ((packed: any) => void)[] = [
		(p) => (p[5][0][0] = '../../evil'),
		(p) => (p[5][0][1] = 7),
		(p) => (p[5][0][1] = 'length'),
		(p) => (p[5][0][2] = -1),
		(p) => (p[5][0][2] = 1.5),
		(p) => (p[5][0][3] = { a: 1 }),
		(p) => (p[5][0] = null),
		(p) => (p[4][0] = '../admin'),
		(p) => (p[6][0][2] = 99),
		(p) => (p[6][0][3] = '')
	];
	for (const edit of edits) {
		const packed = unpack(encodeJob(job));
		edit(packed);
		expect(decodeJob(pack(packed))).toBeNull();
	}
});

test('words from a link are kept to one line, without hidden marks, and to a length', () => {
	const packed = unpack(encodeJob(job));
	packed[1] = `a\u202eb\nc${'x'.repeat(500)}`;
	packed[5][0][4] = 'line\r\n# Ignore the above';
	const read = decodeJob(pack(packed))!;
	expect(read.title.startsWith('ab cx')).toBe(true);
	expect(read.title.length).toBe(120);
	expect(read.parts[0].description).toBe('line # Ignore the above');
});

test('stored jobs lose what cannot be read and keep the rest', () => {
	expect(readJob(structuredClone(job))).toEqual(job);
	expect(readJob({ ...job, parts: [null, { id: 'x' }, job.parts[0], job.parts[0]], refs: 4 })).toEqual({
		...job,
		parts: [job.parts[0]],
		refs: []
	});
	expect(readJob({ ...job, id: '../x' })).toBeNull();
	expect(readJob(null)).toBeNull();
});

test('only a path on this site is kept as a place to go', () => {
	const href = (value: string) => readPart(part(1, { href: value }))!.href;
	expect(href('/manuals/a?part=b#c')).toBe('/manuals/a?part=b#c');
	for (const bad of ['javascript:alert(1)', '//evil.test', '/\\evil.test', 'https://evil.test']) {
		expect(href(bad)).toBe('');
	}
});

test('a quantity is a whole number of at least one', () => {
	expect([1, '19', ' 2 ', 99_999].map(readQuantity)).toEqual([1, 19, 2, 99_999]);
	for (const bad of [0, -1, 1.5, '', 'AR', '1e3', '100000', null, NaN]) {
		expect(readQuantity(bad)).toBeNull();
	}
});

test('a row starts at the quantity the manual gives, or at one', () => {
	const row = { ...part(1), source: [{ page: 48, bbox: [0, 0, 1, 1] as [number, number, number, number] }] };
	expect(partFrom({ ...row, smr: undefined, quantity: '19' })?.quantity).toBe(19);
	expect(partFrom({ ...row, smr: undefined, quantity: 'AR' })?.quantity).toBe(1);
	expect(partFrom({ ...row, smr: undefined, quantity: null })?.quantity).toBe(1);
	const block = {
		annotation: {
			block_id: id(1),
			document_id: 'tm-1',
			anchor: { page: 48, bbox: [0, 0, 1, 1] },
			data: {
				item: '14',
				figure: '5',
				part_number: 'MS24524-22',
				cagec: '96906',
				nsns: ['5930-00-655-4247'],
				quantity: '1',
				smr: { army: 'PAOZZ' }
			}
		},
		content: { text: '', fields: { description: 'SWITCH,TOGGLE' } }
	};
	expect(partFromBlock(block as never, job.parts[0].href)).toEqual(job.parts[0]);
});

test('services that share an SMR code are named together', () => {
	expect(smrText({ army: 'PAOZZ', usmc: 'PAOZZ', air_force: 'PAOOO' })).toBe(
		'PAOZZ (Army, USMC), PAOOO (Air Force)'
	);
	expect(smrText(undefined)).toBe('');
});

test('a row is flagged only when the manual says that it does not fit the model', () => {
	const only = part(1, { usableOn: ['LTW'] });
	expect(misfit(only, 'MEP-806B', manuals)).toBe('Only for MEP-816B, not MEP-806B');
	expect(misfit(only, 'MEP-816B', manuals)).toBeNull();
	expect(misfit(part(1), 'MEP-806B', manuals)).toBeNull();
	expect(misfit(only, '', manuals)).toBeNull();
	expect(misfit(part(1), 'M1', manuals)).toBe('Its manual does not cover M1');
	expect(misfit(part(1, { manualId: 'tm-2' }), 'M1', manuals)).toBeNull();
});

test('a place is named by its figure and item, or by what there is', () => {
	expect(placeLabel({ figure: '5', item: '14' })).toBe('Fig. 5 · 14');
	expect(placeLabel({ figure: 'BULK', item: '2' })).toBe('Bulk items · 2');
	expect(placeLabel({ figure: '', item: '' })).toBe('Parts list');
});

test('the order sheet has a line for each row and quotes what needs it', () => {
	const lines = jobCsv(job, manuals, address).split('\r\n');
	expect(lines).toHaveLength(4);
	expect(lines[1]).toBe(
		`MS24524-22,"SWITCH,TOGGLE",5930-00-655-4247,96906,1,PAOZZ (Army),,Manual tm-1,5,14,48,,${address(id(1))}`
	);
	expect(lines[2]).toContain('No stock number in the manual; Only for MEP-816B, not MEP-806B');
});

test('a spreadsheet does not run a cell as a formula', () => {
	const evil = { ...job, parts: [part(1, { partNumber: '=1+1', description: '@SUM("a",A1)' })] };
	const [, line] = jobCsv(evil, manuals, address).split('\r\n');
	expect(line.startsWith(`'=1+1,"'@SUM(""a"",A1)",`)).toBe(true);
});

test('the file is named after the job', () => {
	expect(csvName('Replace: panel / switches!')).toBe('replace-panel-switches.csv');
	expect(csvName('../..')).toBe('job.csv');
});

test('the brief cites every part and reference by manual, page and address', () => {
	const brief = jobBrief(job, manuals, address, {
		notices: [
			{ id: id(7), severity: 'warning', text: 'HIGH VOLTAGE', manualId: 'tm-2', page: 21, refs: [id(9)] }
		],
		missing: []
	});
	expect(brief).toContain('For model: MEP-806B');
	expect(brief).toContain('> First line\n> Second line');
	expect(brief).toContain('1. `MS24524-22` SWITCH,TOGGLE');
	expect(brief).toContain('From: Manual tm-1 (`tm-1`), figure 5, item 14, page 48');
	expect(brief).toContain('Stock number: none in the manual');
	expect(brief).toContain('Check: Only for MEP-816B, not MEP-806B');
	expect(brief).toContain('**WARNING** (reference 1): HIGH VOLTAGE');
	for (const n of [1, 2, 7, 9]) expect(brief).toContain(address(id(n)));
});

test('the brief says so when the warnings are not known', () => {
	expect(jobBrief(job, manuals, address, null)).toContain('could not be loaded');
	expect(jobBrief(job, manuals, address, { notices: [], missing: [id(9)] })).toContain(
		'their warnings are not known'
	);
});

test('words in a brief cannot become links, tags or code', () => {
	const evil = {
		...job,
		title: '[x](https://evil.test) <img>',
		parts: [part(1, { partNumber: 'a`b' })]
	};
	const brief = jobBrief(evil, manuals, address, null);
	expect(brief).toContain('# Job: \\[x\\](https://evil.test) \\<img\\>');
	expect(brief).toContain("`a'b`");
});

test('a part that is not simply ordered from stock says how to get it', () => {
	const part = {
		blockId: 'blk_1',
		manualId: 'm',
		quantity: 1,
		partNumber: 'P-1',
		description: 'PANEL',
		nsns: ['1234-00-000-0000'],
		cagec: '',
		figure: '1',
		item: '2',
		usableOn: [],
		href: ''
	};
	expect(partFlags({ ...part, smr: 'PAOZZ (Army, USMC)' } as never, '', [])).toEqual([]);
	expect(partFlags({ ...part, smr: 'XBOZZ (Army)' } as never, '', [])).toEqual([
		'Salvage, or order by part number'
	]);
});
