import { resolve } from '$app/paths';
import type { Annotation, Content } from './types';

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
		case 'table':
			name = `Table ${field('table')}. ${field('title')}`;
			break;
		case 'section':
		case 'index':
			name = content?.text.replace(/\s+/g, ' ').replace(/[\s_]+$/, '') || field('title');
			break;
		case 'toc_entry':
			name = [field('number'), field('title')].filter(Boolean).join(' ');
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

/**
 * The lasting address of one block. It leads to wherever the app shows the block. Links from
 * outside the site use this address, so it has to keep working.
 */
export function blockHref(blockId: string): string {
	return resolve('/blocks/[id]', { id: blockId });
}

export function fileHref(manualId: string, path: string): string {
	return resolve('/manuals/[id]/files/[...path]', { id: manualId, path });
}
