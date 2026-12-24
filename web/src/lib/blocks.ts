import { resolve } from '$app/paths';
import type { Annotation, Content, ManualSummary } from './types';

/** "part_row" becomes "Part row". */
export function typeLabel(type: string): string {
	const words = type.replaceAll('_', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A short name for links and headings. */
export function blockName({ type, data }: Annotation, content: Content | null): string {
	const field = (name: string) => (typeof data[name] === 'string' ? data[name] : undefined);
	let name: string | undefined;
	switch (type) {
		case 'part_row':
			name = [field('part_number'), content?.fields?.description].filter(Boolean).join(' ');
			break;
		case 'figure':
			name = `Figure ${field('figure')}. ${field('title')}`;
			break;
		case 'figure_sheet':
			name = `Figure ${field('figure')}, sheet ${data.sheet} of ${data.sheets}`;
			break;
		case 'parts_list':
			name = `Parts list for figure ${field('figure')}`;
			break;
		case 'section':
		case 'index':
			name = field('title');
			break;
		case 'notice':
			name = typeLabel(field('severity') ?? type);
			break;
		case 'callout':
			name = `Callout ${content?.text}`;
			break;
	}
	name ||= content?.text || typeLabel(type);
	return name.length > 90 ? `${name.slice(0, 89)}…` : name;
}

export function manualName(manual: ManualSummary): string {
	return manual.document.short_title ?? manual.document.title;
}

/** The reader, open where the block is and with it highlighted. */
export function pageHref({ document_id, anchor, block_id }: Annotation<unknown>): string {
	const path = resolve('/manuals/[id]/pages/[page]', {
		id: document_id,
		page: String(anchor.page)
	});
	return `${path}?block=${block_id}`;
}

export function fileHref(manualId: string, path: string): string {
	return resolve('/manuals/[id]/files/[...path]', { id: manualId, path });
}
