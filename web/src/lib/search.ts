import { blockHref, blockName, typeLabel } from './blocks';
import { figureHref, identifiers, manualHref, manualName, partHref } from './manual';
import type { ManualSummary, SearchHit } from './types';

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
	/** True when the title is a number, to be set in the fixed-width face. */
	code?: boolean;
	/** The block that a passage or heading is, and its manual, for finding its place. */
	blockId?: string;
	manualId?: string;
}

export const KINDS: { kind: ResultKind; label: string; one: string }[] = [
	{ kind: 'manual', label: 'Manuals', one: 'Manual' },
	{ kind: 'part', label: 'Parts', one: 'Part' },
	{ kind: 'figure', label: 'Figures', one: 'Figure' },
	{ kind: 'section', label: 'Sections', one: 'Section' },
	{ kind: 'text', label: 'In the text', one: 'Text' }
];

const squeeze = (text: string) => text.toLowerCase().replace(/[^a-z0-9]/g, '');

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
export function toResults(hits: SearchHit[], q = ''): Result[] {
	const results = new Map<string, Result & { places: number }>();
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
					field('figure') && `Figure ${field('figure')}, item ${field('item')}`,
					type === 'part_row' && nsn && `NSN ${nsn}`,
					manual_title
				]
					.filter(Boolean)
					.join(' · '),
				snippet: [],
				href: partHref(number),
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
			same.places++;
			if (!same.detail && result.detail) same.detail = result.detail;
		} else {
			results.set(result.key, { ...result, places: 1 });
		}
	}
	return Array.from(results.values(), ({ places, ...result }) => ({
		...result,
		where:
			result.kind === 'part' && places > 1
				? result.where.replace(/^Figure [^·]+(?= ·)/, `Listed ${places} times`)
				: result.where
	}));
}

/** The results in the order of `KINDS`, each kind with its own. */
export function grouped(results: Result[]): { kind: ResultKind; label: string; results: Result[] }[] {
	return KINDS.map(({ kind, label }) => ({
		kind,
		label,
		results: results.filter((r) => r.kind === kind)
	})).filter((group) => group.results.length > 0);
}
