import { resolve } from '$app/paths';
import type { Block, ManualSummary, Section } from './types';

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

export { plural } from './text';

/** "military-parts-catalog" becomes "Parts catalog". */
export function familyLabel(manual: ManualSummary): string {
	if (count(manual, 'part_row') > 0) return 'Parts catalog';
	const family = manual.document.family;
	if (!family) return 'Manual';
	if (family.includes('technical-manual')) return 'Technical manual';
	const words = family.replaceAll('-', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** The tiers that a parse moves through as it is checked. */
export const TRUST: Record<string, { label: string; meaning: string }> = {
	ai_parsed: {
		label: 'AI-parsed',
		meaning: 'Read by the parser and checked by rules. No person has verified it yet.'
	},
	human_verified: { label: 'Human-verified', meaning: 'A person has checked it against the source.' },
	manufacturer_published: {
		label: 'Manufacturer-published',
		meaning: 'Published here by the organisation that wrote it.'
	}
};

export type ManualTab = 'cover' | 'read' | 'figures' | 'parts' | 'schedule' | 'details';

/** The views of a manual, in the order of its tabs. A manual only has the views it has data for. */
export function manualTabs(
	manual: ManualSummary,
	has: { schedule?: boolean } = {}
): { tab: ManualTab; label: string; href: string }[] {
	const id = manual.id;
	const tabs: { tab: ManualTab; label: string; href: string }[] = [
		{ tab: 'cover', label: 'Cover', href: manualHref(id) },
		{ tab: 'read', label: 'Read', href: resolve('/manuals/[id]/read', { id }) }
	];
	if (count(manual, 'figure') > 0) {
		tabs.push({ tab: 'figures', label: 'Figures', href: resolve('/manuals/[id]/figures', { id }) });
	}
	if (count(manual, 'part_row') > 0) {
		tabs.push({ tab: 'parts', label: 'Parts', href: resolve('/manuals/[id]/parts', { id }) });
	}
	if (has.schedule) {
		tabs.push({ tab: 'schedule', label: 'Schedule', href: scheduleHref(id) });
	}
	tabs.push({ tab: 'details', label: 'Details', href: resolve('/manuals/[id]/details', { id }) });
	return tabs;
}

/** A heading as printed, without the row of underscores that some are printed with. */
export function headingText(text: string | undefined): string {
	return (text ?? '')
		.replace(/\s+/g, ' ')
		.trim()
		.replace(/[\s_]+$/, '');
}

export function toSection({ annotation, content }: Block): Section {
	const title = typeof annotation.data.title === 'string' ? annotation.data.title : '';
	return {
		id: annotation.block_id,
		key: annotation.key,
		parent: annotation.parent_id,
		level: typeof annotation.data.level === 'number' ? annotation.data.level : 1,
		label: (headingText(content?.text) || headingText(title) || annotation.key).replace(/\.$/, ''),
		page: annotation.anchor.page
	};
}

export function manualHref(manualId: string): string {
	return resolve('/manuals/[id]', { id: manualId });
}

/** The reader, open at a unit of the manual and, with `blockId`, at one block in it. */
export function readHref(manualId: string, unit: string, blockId?: string): string {
	const path = resolve('/manuals/[id]/read/[section]', {
		id: manualId,
		section: encodeURIComponent(unit)
	});
	return blockId ? `${path}#${blockId}` : path;
}

/** The scanned page that something was read from, as a page of its own. */
export function sourcePageHref(manualId: string, page: number, blockId?: string): string {
	const path = resolve('/manuals/[id]/source/[page]', { id: manualId, page: String(page) });
	return blockId ? `${path}?block=${blockId}` : path;
}

export function figureHref(manualId: string, figure: string, sheet = 1): string {
	return resolve('/manuals/[id]/figures/[figure]/[sheet]', {
		id: manualId,
		figure: encodeURIComponent(figure),
		sheet: String(sheet)
	});
}

/** The manual's maintenance tasks by how often they are done, narrowed by any filters given. */
export function scheduleHref(manualId: string, filter: Record<string, string> = {}): string {
	const params = new URLSearchParams(Object.entries(filter).filter(([, value]) => value));
	const path = resolve('/manuals/[id]/schedule', { id: manualId });
	return params.size > 0 ? `${path}?${params}` : path;
}

/**
 * A part across the whole library, by its part number or stock number. Some have a slash in them,
 * such as 1/0SGT, and `resolve` does not encode what it is given.
 */
export function partHref(number: string): string {
	return resolve('/parts/[number]', { number: encodeURIComponent(number) });
}

export function searchHref(q: string, manualId?: string): string {
	const params = new URLSearchParams({ q });
	if (manualId) params.set('manual', manualId);
	return `${resolve('/search')}?${params}`;
}
