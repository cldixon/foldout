/** Everything that is the same in both themes: type, spacing, borders, layout and motion. */

export const font = {
	/** Text and headings. */
	sans: "'Inter', system-ui, -apple-system, 'Segoe UI', sans-serif",
	/** Anything a person copies or compares exactly: part numbers, manual numbers, page numbers. */
	mono: "'IBM Plex Mono', ui-monospace, 'SF Mono', Menlo, Consolas, monospace"
} as const;

/** Type sizes, in rem of a 16px root. */
export const fontSize = {
	/** 11px. Column heads and the line over a heading, in capitals. */
	label: '0.6875rem',
	/** 12px. Hints, keys, footers. */
	xs: '0.75rem',
	/** 13px. Table rows and dense panels. */
	sm: '0.8125rem',
	/** 14px. Controls and navigation. */
	md: '0.875rem',
	/** 16px. Text for reading. */
	body: '1rem',
	/** 18px. The title of a panel, and of a manual in its bar. */
	lg: '1.125rem',
	/** 22px. A section heading. */
	xl: '1.375rem',
	/** 28px. The title of a page. */
	title: '1.75rem'
} as const;

export const fontWeight = {
	regular: '400',
	medium: '500',
	semibold: '600'
} as const;

export const lineHeight = {
	/** Titles. */
	tight: '1.2',
	/** Controls, rows, labels. */
	snug: '1.35',
	/** Text for reading. */
	body: '1.55'
} as const;

export const letterSpacing = {
	/** Titles, which are large enough to close up a little. */
	title: '-0.01em',
	normal: '0',
	/** Labels in capitals. */
	label: '0.06em'
} as const;

/** Spacing, on a 4px step. The name is the number of steps. */
export const space = {
	0: '0',
	1: '0.25rem',
	2: '0.5rem',
	3: '0.75rem',
	4: '1rem',
	5: '1.25rem',
	6: '1.5rem',
	7: '1.75rem',
	8: '2rem',
	10: '2.5rem',
	12: '3rem',
	16: '4rem'
} as const;

/** Corners are eased: a little on a control, more on a panel. */
export const radius = {
	none: '0',
	/** A key cap, a mark in text. */
	sm: '4px',
	/** A button, a field, a tab. */
	md: '8px',
	/** A card, a panel, a table. */
	lg: '10px',
	/** A chip. */
	pill: '999px'
} as const;

export const borderWidth = {
	/** Every ordinary line. */
	hairline: '1px',
	/** The line under the active tab, and the focus ring. */
	strong: '2px',
	/** The bar at the left of the chosen row. */
	marker: '4px'
} as const;

export const size = {
	/** The height of a table row. */
	row: '2.25rem',
	/** The height of a button, a field and a tab. */
	control: '2.25rem',
	/** The height of the bar at the top of the site. */
	bar: '3.5rem',
	/** The side of the page, and the gap between two panes. */
	gutter: '1.75rem',
	/** The widest that a page of text gets. */
	measure: '68rem',
	/** The widest that a page with two panes gets. */
	wide: '96rem'
} as const;

export const opacity = {
	/** The highlight over a callout on a drawing, so the label under it stays readable. */
	callout: '0.45',
	disabled: '0.5'
} as const;

/** Shadows. A panel lifts a little off the ground, and what opens over the page lifts more. */
export const shadow = {
	/** A button or a field. */
	control: '0 1px 1px rgb(22 24 29 / 0.04)',
	/** A card, a table, a panel. */
	panel: '0 1px 2px rgb(22 24 29 / 0.05), 0 4px 14px rgb(22 24 29 / 0.05)',
	/** A dialog, a drawer, a menu. */
	overlay: '0 8px 16px rgb(22 24 29 / 0.08), 0 24px 64px rgb(22 24 29 / 0.2)'
} as const;

export const duration = {
	/** Hover and press. */
	fast: '100ms',
	/** A drawer or a palette opening. */
	base: '180ms'
} as const;

export const scale = {
	font,
	fontSize,
	fontWeight,
	lineHeight,
	letterSpacing,
	space,
	radius,
	borderWidth,
	size,
	opacity,
	shadow,
	duration
} as const;

export type ScaleGroup = keyof typeof scale;
