import type { Reference } from './types';

const escape = (text: string) => text.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

/**
 * Cuts a paragraph into plain text and the phrases that refer to something else in the manual,
 * such as "figure 2-1", so that those can be links.
 */
export function withReferences(
	text: string,
	refs: Reference[]
): { text: string; ref?: Reference }[] {
	if (refs.length === 0) return [{ text }];
	// The longest first, so that "figure 2-14a" is not taken for "figure 2-14".
	const byLength = [...refs].sort((a, b) => b.ref.length - a.ref.length);
	const pattern = new RegExp(
		byLength.map((r) => `${escape(r.ref).replace(/\s+/g, '\\s+')}(?![\\w-])`).join('|'),
		'gi'
	);
	const parts: { text: string; ref?: Reference }[] = [];
	let from = 0;
	for (const match of text.matchAll(pattern)) {
		const found = match[0].replace(/\s+/g, ' ').toLowerCase();
		const ref = byLength.find((r) => r.ref.toLowerCase() === found);
		if (!ref) continue;
		if (match.index > from) parts.push({ text: text.slice(from, match.index) });
		parts.push({ text: match[0], ref });
		from = match.index + match[0].length;
	}
	if (from < text.length) parts.push({ text: text.slice(from) });
	return parts;
}

/**
 * A warning's words without the "WARNING!" that is printed over them, which the app shows as a
 * label, and without the line breaks of the printed page.
 */
export function noticeText(text: string, severity: string): string {
	const lines = text.split('\n');
	const first = lines[0].replace(/[^a-z]/gi, '').toLowerCase();
	if (lines.length > 1 && first === severity.toLowerCase()) lines.shift();
	return lines.join(' ').replace(/\s+/g, ' ').trim();
}

export const SEVERITY: Record<string, string> = {
	danger: 'Danger',
	warning: 'Warning',
	caution: 'Caution',
	note: 'Note'
};
