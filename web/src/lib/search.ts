import { blockHref, blockName, typeLabel } from './blocks';
import { figureHref, identifiers, manualHref, manualName, partHref } from './manual';
import type { ClosePart, ManualSummary, SearchHit } from './types';

export type ResultKind = 'manual' | 'part' | 'figure' | 'section' | 'text';

/** One line of search results, whatever kind of thing it is. */
export interface Result {
	key: string;
	kind: ResultKind;
	title: string;
	/** Said after the title, in fewer words: a part's name, a figure's sheet. */
	detail: string;
	/** Where it is: the manual and what it is in. */
	where: string;
	snippet: SearchHit['snippet'];
	href: string;
	/** The models that a part is for, when it does not fit all that its manual covers. */
	only?: string[];
	/** True when the query is this part's whole number, so that it is surely what was meant. */
	exact?: boolean;
	/** True when the title is a number, to be set in the fixed-width face. */
	code?: boolean;
	/** The block that a passage or heading is, and its manual, for finding its place. */
	blockId?: string;
	manualId?: string;
}

/** What a search found. */
export interface Found {
	results: Result[];
	/** True when the query is a part or stock number that is not there. */
	missing: boolean;
	/** Then: the parts whose number is one character off. */
	close: Result[];
}

export const KINDS: { kind: ResultKind; label: string; one: string }[] = [
	{ kind: 'manual', label: 'Manuals', one: 'Manual' },
	{ kind: 'part', label: 'Parts', one: 'Part' },
	{ kind: 'figure', label: 'Figures', one: 'Figure' },
	{ kind: 'section', label: 'Sections', one: 'Section' },
	{ kind: 'text', label: 'In the text', one: 'Text' }
];

const squeeze = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

/**
 * Whether a query reads as one part or stock number, dashes left out or not: "88 21962",
 * "5930 01 376 2001" or "MS 24524-22", but not "table 4-2".
 */
export function isNumber(q: string): boolean {
	const words = q.trim().split(/\s+/);
	return (
		(q.match(/\d/g) ?? []).length >= 5 &&
		!q.includes('"') &&
		words.every((word) => /\d/.test(word) || /^[a-z]{1,3}$/i.test(word))
	);
}

const isPart = ({ annotation: { type } }: SearchHit) => type === 'part_row' || type === 'index_entry';

function numbersOf({ annotation: { data } }: SearchHit): string[] {
	const nsns = Array.isArray(data.nsns) ? data.nsns : [];
	return [data.part_number, data.nsn, ...nsns].filter((n) => typeof n === 'string').map(squeeze);
}

/**
 * Whether the query is a number that nothing in the library has. The API then still finds parts
 * that share some of its digits, and any of those would be the wrong part.
 */
export function isMissing(hits: SearchHit[], q: string): boolean {
	if (!isNumber(q) || hits.some((hit) => hit.matched !== 'text')) return false;
	// Two numbers can be typed at once.
	const words = q.split(/\s+/).map(squeeze).filter((word) => word.length >= 5);
	return !hits.some((hit) => isPart(hit) && numbersOf(hit).some((n) => words.includes(n)));
}

export const withoutParts = (hits: SearchHit[]) => hits.filter((hit) => !isPart(hit));

export function closeResult({ number, description }: ClosePart): Result {
	return {
		key: `close:${number}`,
		kind: 'part',
		title: number,
		detail: description,
		where: '',
		snippet: [],
		href: partHref(number),
		code: true
	};
}

/** The models a part is for, when its rows say so and leave out some that the manuals cover. */
function onlyFor(listed: SearchHit['listed'], manuals: ManualSummary[]): string[] | undefined {
	const codes = listed?.usable_on ?? [];
	if (codes.length === 0) return undefined;
	const equipment = manuals
		.filter((manual) => codes.some((c) => c.manual === manual.id))
		.flatMap((manual) =>
			(manual.document.equipment ?? []).map((e) => ({
				model: e.model,
				fits: codes.some((c) => c.manual === manual.id && c.code === e.usable_on_code)
			}))
		);
	const fitting = equipment.filter((e) => e.fits);
	if (fitting.length === 0 || fitting.length === equipment.length) return undefined;
	return [...new Set(fitting.map((e) => e.model))];
}

/** The manuals whose name, numbers or equipment hold every word of the query. */
export function matchManuals(manuals: ManualSummary[], q: string): Result[] {
	const words = q.toLowerCase().split(/\s+/).filter(Boolean);
	if (words.length === 0) return [];
	return manuals
		.filter((manual) => {
			const { document } = manual;
			const text = [
				document.title,
				document.short_title,
				identifiers(manual),
				...(document.equipment ?? []).flatMap((e) => [e.model, e.description, e.nsn])
			]
				.join(' ')
				.toLowerCase();
			const squeezed = squeeze(text);
			return words.every((w) => text.includes(w) || (squeeze(w) && squeezed.includes(squeeze(w))));
		})
		.map(manualResult);
}

export function manualResult(manual: ManualSummary): Result {
	return {
		key: `manual:${manual.id}`,
		kind: 'manual',
		title: manualName(manual),
		detail: identifiers(manual),
		where: (manual.document.equipment ?? []).map((e) => e.model).join(', '),
		snippet: [],
		href: manualHref(manual.id)
	};
}

/**
 * Sorts what the API found into kinds, and folds together the hits that lead to the same place:
 * a part listed in three figures is one part.
 */
export function toResults(hits: SearchHit[], q = '', manuals: ManualSummary[] = []): Result[] {
	const results = new Map<string, Result>();
	const asked = squeeze(q);
	for (const hit of hits) {
		const { annotation, content, manual_title } = hit;
		const { type, data, document_id, block_id, key } = annotation;
		const field = (name: string) => (typeof data[name] === 'string' ? (data[name] as string) : '');
		let result: Result;
		if (type === 'part_row' || type === 'index_entry') {
			const nsn = field('nsn') || (Array.isArray(data.nsns) ? String(data.nsns[0] ?? '') : '');
			// A stock number that was asked for leads to the part under that number.
			const byStock = !!nsn && !!asked && squeeze(nsn).startsWith(asked) && !field('part_number');
			const number = byStock ? nsn : field('part_number') || nsn;
			result = {
				key: `part:${squeeze(number)}`,
				kind: 'part',
				title: number,
				detail: content?.fields?.description ?? '',
				where: [
					(hit.listed?.times ?? 1) > 1
						? `Listed ${hit.listed?.times} times`
						: field('figure') && `Figure ${field('figure')}, item ${field('item')}`,
					type === 'part_row' && nsn && `NSN ${nsn}`,
					manual_title
				]
					.filter(Boolean)
					.join(' · '),
				snippet: [],
				href: partHref(number),
				only: onlyFor(hit.listed, manuals),
				exact: !!asked && numbersOf(hit).includes(asked),
				code: true
			};
		} else if (type === 'figure' || type === 'figure_sheet' || type === 'callout') {
			const sheet = key.match(/^fig-(.+)\/sheet-(\d+)(\/|$)/);
			const figure = sheet?.[1] ?? field('figure');
			const href = figureHref(document_id, figure, sheet ? Number(sheet[2]) : 1);
			result = {
				key: `figure:${href}`,
				kind: 'figure',
				title:
					type === 'callout'
						? `Figure ${figure}, callout ${content?.text ?? ''}`
						: (content?.text.replace(/\s+/g, ' ') ?? blockName(annotation, content)),
				detail: '',
				where: manual_title,
				snippet: [],
				href
			};
		} else if (type === 'section' || type === 'toc_entry' || type === 'index') {
			const target = type === 'toc_entry' ? annotation.links.find((l) => l.target)?.target : null;
			// A line of a list of figures or tables leads to the figure or table.
			const kind = field('kind') === 'figure' ? 'figure' : 'section';
			const named = field('kind') === 'figure' || field('kind') === 'table';
			result = {
				key: `block:${target ?? block_id}`,
				kind,
				title: named
					? `${typeLabel(field('kind'))} ${field('number')}. ${field('title')}`
					: blockName(annotation, content),
				detail: '',
				where: manual_title,
				snippet: [],
				// The entry's own address leads on to its target, or to the entry when that is withheld.
				href: blockHref(block_id),
				blockId: block_id,
				manualId: document_id
			};
		} else {
			result = {
				key: `block:${block_id}`,
				kind: 'text',
				title:
					type === 'table'
						? blockName(annotation, content)
						: type === 'notice'
							? typeLabel(field('severity') || 'notice')
							: type === 'table_row'
								? 'Table row'
								: '',
				detail: '',
				where: manual_title,
				snippet: hit.snippet,
				href: blockHref(block_id),
				blockId: block_id,
				manualId: document_id
			};
		}
		const same = results.get(result.key);
		if (same) {
			if (!same.detail && result.detail) same.detail = result.detail;
		} else {
			results.set(result.key, result);
		}
	}
	return [...results.values()];
}

/** The results in the order of `KINDS`, each kind with its own. */
export function grouped(results: Result[]): { kind: ResultKind; label: string; results: Result[] }[] {
	return KINDS.map(({ kind, label }) => ({
		kind,
		label,
		results: results.filter((r) => r.kind === kind)
	})).filter((group) => group.results.length > 0);
}
