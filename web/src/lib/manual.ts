import { resolve } from '$app/paths';
import type { Block, FigureData, FigureSummary, ManualSummary, Section } from './types';

export function manualName(manual: ManualSummary): string {
	return manual.document.short_title ?? manual.document.title;
}

/** "Army TM 5-693, Air Force TO 35C2". */
export function identifiers(manual: ManualSummary): string {
	return manual.document.identifiers.map((i) => `${i.system} ${i.value}`).join(', ');
}

export function count(manual: ManualSummary, type: string): number {
	return manual.document.block_counts?.[type] ?? 0;
}

export type ManualTab = 'overview' | 'pages' | 'figures' | 'parts';

/** The views of a manual, in the order of its tabs. A manual only has the views it has data for. */
export function manualTabs(
	manual: ManualSummary
): { tab: ManualTab; label: string; href: string }[] {
	const id = manual.id;
	const tabs: { tab: ManualTab; label: string; href: string }[] = [
		{ tab: 'overview', label: 'Overview', href: resolve('/manuals/[id]', { id }) },
		{ tab: 'pages', label: 'Pages', href: resolve('/manuals/[id]/pages', { id }) }
	];
	if (count(manual, 'figure') > 0) {
		tabs.push({ tab: 'figures', label: 'Figures', href: resolve('/manuals/[id]/figures', { id }) });
	}
	if (count(manual, 'part_row') > 0) {
		tabs.push({ tab: 'parts', label: 'Parts', href: resolve('/manuals/[id]/parts', { id }) });
	}
	return tabs;
}

export function toSection({ annotation, content }: Block): Section {
	const title = typeof annotation.data.title === 'string' ? annotation.data.title : '';
	const printed = content?.text.replace(/\s+/g, ' ').trim();
	return {
		id: annotation.block_id,
		parent: annotation.parent_id,
		level: typeof annotation.data.level === 'number' ? annotation.data.level : 1,
		// Some headings are printed with a row of underscores after them.
		label: (printed || title || annotation.key).replace(/[\s_.]+$/, ''),
		page: annotation.anchor.page
	};
}

export function toFigure({ annotation }: Block<FigureData>): FigureSummary {
	return {
		id: annotation.block_id,
		figure: annotation.data.figure,
		title: annotation.data.title,
		sheets: annotation.data.sheets,
		page: annotation.anchor.page
	};
}

/**
 * The headings that a page falls under, outermost first. Sections are in reading order, so the
 * innermost one is the last that starts on or before the page.
 */
export function sectionPath(sections: Section[], page: number): Section[] {
	const last = sections.findLast((section) => section.page <= page);
	const path: Section[] = [];
	for (let section = last; section;) {
		path.unshift(section);
		const parent = section.parent;
		section = parent ? sections.find((s) => s.id === parent) : undefined;
	}
	return path;
}

export function pageHref(manualId: string, page: number, blockId?: string): string {
	const path = resolve('/manuals/[id]/pages/[page]', { id: manualId, page: String(page) });
	return blockId ? `${path}?block=${blockId}` : path;
}

export function figureHref(manualId: string, figure: string, sheet = 1): string {
	return resolve('/manuals/[id]/figures/[figure]/[sheet]', {
		id: manualId,
		figure,
		sheet: String(sheet)
	});
}

export function searchHref(q: string, manualId?: string): string {
	const params = new URLSearchParams({ q });
	if (manualId) params.set('manual', manualId);
	return `${resolve('/search')}?${params}`;
}
