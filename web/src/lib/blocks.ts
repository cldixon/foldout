import type { Annotation, Content } from './types';

/** "part_row" becomes "Part row". */
export function typeLabel(type: string): string {
	const words = type.replaceAll('_', ' ');
	return words.charAt(0).toUpperCase() + words.slice(1);
}

/** A block's text, or its fields when it has none. */
export function blockText(content: Content | null): string {
	if (!content) return '';
	if (content.text) return content.text;
	return Object.entries(content)
		.filter(([key, value]) => key !== 'block_id' && key !== 'tenant_id' && isScalar(value))
		.map(([, value]) => String(value))
		.join(' · ');
}

function isScalar(value: unknown): boolean {
	return typeof value === 'string' || typeof value === 'number';
}

export function blockName(annotation: Annotation, content: Content | null): string {
	const text = blockText(content);
	if (!text) return typeLabel(annotation.type);
	return text.length > 80 ? `${text.slice(0, 79)}…` : text;
}
