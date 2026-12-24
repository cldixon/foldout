import { smrHint } from './smr.ts';
import type { Block, ManualSummary, PartLine, PartRowData } from './types';

/**
 * A job: the parts to pull or order for a repair, and the places in the manuals that explain it.
 * This file is the part that needs neither a browser nor a server, so that it can be tested alone.
 */

/** A row of a parts list, with enough of it kept to draw the job without asking the server. */
export interface JobPart {
	/** The block id of the parts-list row. */
	id: string;
	manualId: string;
	quantity: number;
	partNumber: string;
	description: string;
	nsns: string[];
	cagec: string;
	/** Empty when the row is not in a figure, and "BULK" for bulk items. */
	figure: string;
	item: string;
	/** As printed for each service, such as "PAOZZ (Army, USMC), PAOOO (Air Force)". */
	smr: string;
	usableOn: string[];
	page: number;
	/** Where the app shows the row. Empty when only its lasting address is known. */
	href: string;
}

export type RefKind = 'section' | 'table' | 'figure';

export interface JobRef {
	id: string;
	manualId: string;
	kind: RefKind;
	title: string;
	page: number;
	href: string;
}

export interface Job {
	id: string;
	title: string;
	note: string;
	/** The model the job is for, as the manuals name it. Empty when it was not said. */
	model: string;
	parts: JobPart[];
	refs: JobRef[];
	/** When it was last changed. */
	at: number;
}

export const MAX_QUANTITY = 99_999;
export const MAX_TITLE = 120;
export const MAX_NOTE = 2000;

/** What a warning on a job says, and which of the pinned references it applies to. */
export interface JobNotice {
	id: string;
	severity: string;
	text: string;
	manualId: string;
	page: number;
	refs: string[];
}

export interface JobNotices {
	notices: JobNotice[];
	/** Pinned blocks that the library no longer has, so that nothing is known about them. */
	missing: string[];
}

// Reading a job. One comes from the browser's storage or from a link that anyone could have
// written, so nothing in it is taken on trust.

const BLOCK_ID = /^blk_[0-9a-f]{20}$/;
const MANUAL_ID = /^[a-z0-9-]{1,100}$/;
const KINDS: readonly string[] = ['section', 'table', 'figure'] satisfies RefKind[];

export const isBlockId = (id: unknown): id is string => typeof id === 'string' && BLOCK_ID.test(id);

type Fields = Record<string, unknown>;
const isFields = (value: unknown): value is Fields =>
	typeof value === 'object' && value !== null && !Array.isArray(value);

/** Text on one line, without control characters or the marks that reverse how text reads. */
function line(value: unknown, max = 300): string {
	if (typeof value !== 'string') return '';
	return value
		.replace(/[\p{Cc}\u2028\u2029]+/gu, ' ')
		.replace(/[\u200b\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, '')
		.trim()
		.slice(0, max);
}

function lines(value: unknown, max: number): string {
	if (typeof value !== 'string') return '';
	return value
		.slice(0, max)
		.split(/\r?\n/)
		.map((text) => line(text, max))
		.join('\n')
		.trim();
}

const list = (value: unknown): string[] =>
	Array.isArray(value)
		? value
				.slice(0, 20)
				.map((item) => line(item, 60))
				.filter(Boolean)
		: [];

/** A path on this site, or nothing. "//elsewhere" and "javascript:" are not paths. */
const path = (value: unknown): string =>
	typeof value === 'string' && /^\/(?![/\\])[^\s\\]*$/.test(value) ? value : '';

const pageNumber = (value: unknown): number =>
	Number.isInteger(value) && Number(value) > 0 && Number(value) < 100_000 ? Number(value) : 0;

/** A whole number of at least one, or null when that is not what was given. */
export function readQuantity(value: unknown): number | null {
	const n = typeof value === 'string' && /^\s*\d+\s*$/.test(value) ? Number(value) : value;
	return Number.isInteger(n) && Number(n) >= 1 && Number(n) <= MAX_QUANTITY ? Number(n) : null;
}

export function readPart(value: unknown): JobPart | null {
	if (!isFields(value)) return null;
	const { id, manualId } = value;
	const quantity = readQuantity(value.quantity);
	const partNumber = line(value.partNumber, 100);
	if (!isBlockId(id) || typeof manualId !== 'string' || !MANUAL_ID.test(manualId)) return null;
	if (quantity === null || !partNumber) return null;
	return {
		id,
		manualId,
		quantity,
		partNumber,
		description: line(value.description),
		nsns: list(value.nsns),
		cagec: line(value.cagec, 20),
		figure: line(value.figure, 40),
		item: line(value.item, 40),
		smr: line(value.smr, 120),
		usableOn: list(value.usableOn),
		page: pageNumber(value.page),
		href: path(value.href)
	};
}

export function readRef(value: unknown): JobRef | null {
	if (!isFields(value)) return null;
	const { id, manualId, kind } = value;
	const title = line(value.title);
	if (!isBlockId(id) || typeof manualId !== 'string' || !MANUAL_ID.test(manualId)) return null;
	if (typeof kind !== 'string' || !KINDS.includes(kind) || !title) return null;
	return {
		id,
		manualId,
		kind: kind as RefKind,
		title,
		page: pageNumber(value.page),
		href: path(value.href)
	};
}

function unique<T extends { id: string }>(items: T[]): T[] {
	const seen = new Set<string>();
	return items.filter(({ id }) => !seen.has(id) && seen.add(id));
}

const readAll = <T extends { id: string }>(value: unknown, read: (item: unknown) => T | null) =>
	unique((Array.isArray(value) ? value : []).map(read).filter((item) => item !== null));

/** A job from storage. A row that cannot be read is left out, so that the others are not lost. */
export function readJob(value: unknown): Job | null {
	if (!isFields(value) || typeof value.id !== 'string' || !/^[a-z0-9]{1,40}$/.test(value.id)) {
		return null;
	}
	return {
		id: value.id,
		title: line(value.title, MAX_TITLE) || 'Untitled job',
		note: lines(value.note, MAX_NOTE),
		model: line(value.model, 100),
		parts: readAll(value.parts, readPart),
		refs: readAll(value.refs, readRef),
		at: typeof value.at === 'number' && Number.isFinite(value.at) ? value.at : 0
	};
}

// Making rows from what the pages have.

const SERVICES: Record<string, string> = { army: 'Army', air_force: 'Air Force', usmc: 'USMC' };

/** The SMR codes, with the services that share one named together. */
export function smrText(smr: Record<string, string> | undefined): string {
	const byCode = new Map<string, string[]>();
	for (const [service, code] of Object.entries(smr ?? {})) {
		byCode.set(code, [...(byCode.get(code) ?? []), SERVICES[service] ?? service]);
	}
	return Array.from(byCode, ([code, services]) => `${code} (${services.join(', ')})`).join(', ');
}

/** What the pages know about a row. The pages name some of it differently. */
export type PartSource = Pick<
	PartLine,
	'id' | 'item' | 'partNumber' | 'cagec' | 'nsns' | 'quantity' | 'description' | 'usableOn' | 'source'
> & {
	manualId: string;
	figure: string;
	smr?: Record<string, string>;
	/** Where the app shows the row. */
	href: string | null;
};

/** The manual's own quantity is where the job starts. "AR" and the like, as required, become 1. */
export function partFrom(row: PartSource): JobPart | null {
	return readPart({
		...row,
		quantity: readQuantity(row.quantity) ?? 1,
		smr: smrText(row.smr),
		page: row.source[0]?.page,
		href: row.href ?? ''
	});
}

/** The same from a parts-list block, as the figure view has it. */
export function partFromBlock({ annotation, content }: Block<PartRowData>, href: string) {
	const facts = annotation.data;
	return partFrom({
		id: annotation.block_id,
		manualId: annotation.document_id,
		item: facts.item,
		partNumber: facts.part_number,
		cagec: facts.cagec,
		nsns: facts.nsns,
		quantity: facts.quantity,
		description: content?.fields?.description ?? content?.text ?? '',
		usableOn: facts.usable_on ?? [],
		source: [annotation.anchor],
		figure: facts.figure ?? '',
		smr: facts.smr,
		href
	});
}

/** "Fig. 5 · 14", or whatever there is of it. */
export function placeLabel({ figure, item }: Pick<JobPart, 'figure' | 'item'>): string {
	const place = figure === 'BULK' ? 'Bulk items' : figure ? `Fig. ${figure}` : 'Parts list';
	return item ? `${place} · ${item}` : place;
}

// What the parsed data says about a part.

/** Why a row may not be for the job's model. Null when it fits, or when nothing says otherwise. */
export function misfit(part: JobPart, model: string, manuals: ManualSummary[]): string | null {
	if (!model) return null;
	const equipment = manuals.find((m) => m.id === part.manualId)?.document.equipment ?? [];
	if (equipment.length === 0) return null;
	const own = equipment.find((e) => e.model === model);
	if (!own) return `Its manual does not cover ${model}`;
	if (part.usableOn.length === 0 || !own.usable_on_code) return null;
	if (part.usableOn.includes(own.usable_on_code)) return null;
	const others = part.usableOn.map(
		(code) => equipment.find((e) => e.usable_on_code === code)?.model ?? code
	);
	return `Only for ${others.join(', ')}, not ${model}`;
}

export function partFlags(part: JobPart, model: string, manuals: ManualSummary[]): string[] {
	const fit = misfit(part, model, manuals);
	// The job keeps the codes as text, such as "PAOZZ (Army, USMC)". The hint is empty for a part
	// that is simply ordered from stock.
	const keys = Object.fromEntries(Object.entries(SERVICES).map(([key, name]) => [name, key]));
	const codes = Object.fromEntries(
		Array.from(part.smr.matchAll(/(\S+) \(([^)]*)\)/g)).flatMap(([, code, services]) =>
			services.split(', ').map((name) => [keys[name] ?? name, code])
		)
	);
	const how = smrHint(codes);
	return [
		...(part.nsns.length === 0 ? ['No stock number in the manual'] : []),
		...(how ? [how] : []),
		...(fit ? [fit] : [])
	];
}

const manualTitle = (id: string, manuals: ManualSummary[]) => {
	const manual = manuals.find((m) => m.id === id);
	return manual ? (manual.document.short_title ?? manual.document.title) : id;
};

// Sharing. The job is written into the link itself, as lists instead of named fields, and each
// manual is named once. Links to places are left out: a block's lasting address leads there.

const VERSION = 1;
/** Far more than any real job. It keeps a made-up link from stalling the page. */
const MAX_LINK = 500_000;

export function encodeJob(job: Omit<Job, 'id' | 'at'>): string {
	const manuals = [...new Set([...job.parts, ...job.refs].map((item) => item.manualId))];
	const short = (id: string) => id.slice('blk_'.length);
	const packed = [
		VERSION,
		job.title,
		job.note,
		job.model,
		manuals,
		job.parts.map((p) => [
			short(p.id),
			manuals.indexOf(p.manualId),
			p.quantity,
			p.partNumber,
			p.description,
			p.nsns,
			p.cagec,
			p.figure,
			p.item,
			p.smr,
			p.usableOn,
			p.page
		]),
		job.refs.map((r) => [short(r.id), manuals.indexOf(r.manualId), KINDS.indexOf(r.kind), r.title, r.page])
	];
	let binary = '';
	for (const byte of new TextEncoder().encode(JSON.stringify(packed))) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/**
 * A job from a link, or null. One bad row makes the whole link bad: a parts list with a part
 * silently missing is worse than none.
 */
export function decodeJob(encoded: string): Omit<Job, 'id' | 'at'> | null {
	if (!encoded || encoded.length > MAX_LINK || !/^[A-Za-z0-9_-]+$/.test(encoded)) return null;
	let packed: unknown;
	try {
		const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
		const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
		packed = JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		return null;
	}
	if (!Array.isArray(packed) || packed[0] !== VERSION) return null;
	const [, title, note, model, manuals, partList, refList] = packed;
	if (![manuals, partList, refList].every(Array.isArray)) return null;

	const parts = partList.map((p: unknown) =>
		Array.isArray(p)
			? readPart({
					id: `blk_${p[0]}`,
					manualId: manuals[p[1]],
					quantity: p[2],
					partNumber: p[3],
					description: p[4],
					nsns: p[5],
					cagec: p[6],
					figure: p[7],
					item: p[8],
					smr: p[9],
					usableOn: p[10],
					page: p[11]
				})
			: null
	);
	const refs = refList.map((r: unknown) =>
		Array.isArray(r)
			? readRef({
					id: `blk_${r[0]}`,
					manualId: manuals[r[1]],
					kind: KINDS[r[2]],
					title: r[3],
					page: r[4]
				})
			: null
	);
	if ([...parts, ...refs].includes(null)) return null;
	return {
		title: line(title, MAX_TITLE) || 'Untitled job',
		note: lines(note, MAX_NOTE),
		model: line(model, 100),
		parts: unique(parts as JobPart[]),
		refs: unique(refs as JobRef[])
	};
}

// Taking it elsewhere.

/** Turns a block id into its lasting address, with the site's own origin. */
export type Address = (blockId: string) => string;

/**
 * A cell of a CSV file. A spreadsheet runs a cell that starts with one of these signs as a
 * formula, and a shared job's words are anyone's, so such a cell is marked as text.
 */
function cell(value: string | number): string {
	if (typeof value === 'number') return String(value);
	const text = /^[=+\-@\t\r]/.test(value) ? `'${value}` : value;
	return /[",\r\n]/.test(text) ? `"${text.replaceAll('"', '""')}"` : text;
}

/** The order sheet: one line for each row of the job, so that each can be traced to its source. */
export function jobCsv(job: Omit<Job, 'id' | 'at'>, manuals: ManualSummary[], address: Address): string {
	const head = [
		'Part number',
		'Description',
		'Stock number',
		'CAGE',
		'Quantity',
		'SMR',
		'Usable on',
		'Manual',
		'Figure',
		'Item',
		'Page',
		'Check',
		'Address'
	];
	const rows = job.parts.map((p) => [
		p.partNumber,
		p.description,
		p.nsns.join('; '),
		p.cagec,
		p.quantity,
		p.smr,
		p.usableOn.join('; '),
		manualTitle(p.manualId, manuals),
		p.figure,
		p.item,
		p.page || '',
		partFlags(p, job.model, manuals).join('; '),
		address(p.id)
	]);
	return [head, ...rows].map((row) => row.map(cell).join(',') + '\r\n').join('');
}

/** A name for the order sheet's file, such as "replace-the-control-panel-switches.csv". */
export function csvName(title: string): string {
	const words = title
		.toLowerCase()
		.replace(/[^\p{L}\p{N}]+/gu, '-')
		.replace(/^-+|-+$/g, '')
		.slice(0, 60);
	return `${words || 'job'}.csv`;
}

/** Words as Markdown text, so that brackets in them do not become links or tags. */
const plain = (text: string) => text.replace(/[\\`*[\]<>]/g, '\\$&');
const code = (text: string) => `\`${text.replaceAll('`', "'")}\``;

/**
 * The job as Markdown for an agent. Each part and reference is cited by manual, page and lasting
 * address, whose last piece is the block id that the MCP server's tools take. `notices` is null
 * when the warnings are not known, which the brief then says.
 */
export function jobBrief(
	job: Omit<Job, 'id' | 'at'>,
	manuals: ManualSummary[],
	address: Address,
	notices: JobNotices | null
): string {
	const manual = (id: string) => `${plain(manualTitle(id, manuals))} (${code(id)})`;
	const page = (n: number) => (n ? `, page ${n}` : '');
	const out = [`# Job: ${plain(job.title)}`, ''];
	if (job.model) out.push(`For model: ${plain(job.model)}`, '');
	if (job.note) out.push(...job.note.split('\n').map((text) => `> ${plain(text)}`), '');
	out.push(
		'The parts and references below come from manuals in Foldout. Each address ends in a block id, ' +
			'which the Foldout MCP server can look up.',
		''
	);

	out.push(`## Parts (${job.parts.length})`, '');
	if (job.parts.length === 0) out.push('None yet.');
	job.parts.forEach((p, i) => {
		const place = [
			p.figure === 'BULK' ? 'bulk items' : p.figure && `figure ${plain(p.figure)}`,
			p.item && `item ${plain(p.item)}`
		].filter(Boolean);
		out.push(
			`${i + 1}. ${code(p.partNumber)} ${plain(p.description)}`,
			`   - Quantity: ${p.quantity}`,
			`   - Stock number: ${p.nsns.length > 0 ? p.nsns.map(code).join(', ') : 'none in the manual'}`
		);
		if (p.cagec) out.push(`   - CAGE: ${code(p.cagec)}`);
		if (p.smr) out.push(`   - SMR: ${plain(p.smr)}`);
		const fit = misfit(p, job.model, manuals);
		if (fit) out.push(`   - Check: ${plain(fit)}`);
		out.push(
			`   - From: ${[manual(p.manualId), ...place].join(', ')}${page(p.page)}`,
			`   - Address: ${address(p.id)}`
		);
	});

	out.push('', `## References (${job.refs.length})`, '');
	if (job.refs.length === 0) out.push('None yet.');
	job.refs.forEach((r, i) => {
		out.push(
			`${i + 1}. ${plain(r.title)} (${r.kind})`,
			`   - From: ${manual(r.manualId)}${page(r.page)}`,
			`   - Address: ${address(r.id)}`
		);
	});

	if (job.refs.length > 0) {
		out.push('', '## Warnings and cautions that apply', '');
		if (!notices) {
			out.push('These could not be loaded. Read the references for their warnings before any work.');
		} else {
			if (notices.notices.length === 0) out.push('None were found for these references.');
			for (const n of notices.notices) {
				const on = n.refs
					.map((id) => job.refs.findIndex((r) => r.id === id) + 1)
					.filter((number) => number > 0);
				out.push(
					`- **${n.severity.toUpperCase()}** (reference ${on.join(', ')}): ${plain(n.text)}`,
					`  ${address(n.id)}`
				);
			}
			if (notices.missing.length > 0) {
				out.push(
					'',
					'These references are not in the library any more, so their warnings are not known: ' +
						notices.missing.map(address).join(', ')
				);
			}
		}
	}
	return `${out.join('\n')}\n`;
}
