import { resolve } from '$app/paths';
import { figureHref, pageHref } from './manual';
import type { Annotation, BlockDetail, Content } from './types';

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

/** The page for one block. Links from outside the site use this address, so it has to keep working. */
export function blockHref(blockId: string): string {
	return resolve('/blocks/[id]', { id: blockId });
}

/** The reader, open where the block is and with it highlighted. */
export function sourceHref({ document_id, anchor, block_id }: Annotation<unknown>): string {
	return pageHref(document_id, anchor.page, block_id);
}

export function fileHref(manualId: string, path: string): string {
	return resolve('/manuals/[id]/files/[...path]', { id: manualId, path });
}

/**
 * The figure view for a block that is a drawing, is on one, or is a part shown on one. A sheet's
 * key is "fig-2/sheet-1", and the keys of its callouts start with that.
 */
export function drawingHref(block: BlockDetail): string | undefined {
	const { type, data, document_id, block_id } = block.annotation;
	const onSheet = (key: string | undefined) => key?.match(/^fig-(.+)\/sheet-(\d+)(\/|$)/);
	if (type === 'figure' && typeof data.figure === 'string') {
		return figureHref(document_id, data.figure);
	}
	if (type === 'figure_sheet' || type === 'callout') {
		const sheet = onSheet(block.annotation.key);
		return sheet ? figureHref(document_id, sheet[1], Number(sheet[2])) : undefined;
	}
	if (type === 'part_row' && typeof data.figure === 'string') {
		const callout = block.links.find((link) => link.type === 'callout' && link.annotation);
		const sheet = onSheet(callout?.annotation?.key);
		return `${figureHref(document_id, data.figure, sheet ? Number(sheet[2]) : 1)}?part=${block_id}`;
	}
}
