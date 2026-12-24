import type { Bbox } from '#lib/types.ts';

// What `api/src/views.rs` puts in a tool's result for the view to draw.

interface ManualRef {
	id: string;
	title: string;
	revision: string;
}

export interface Part {
	id: string;
	url: string | null;
	item: string;
	indent: number;
	part_number: string;
	cagec: string | null;
	nsns: string[] | null;
	quantity: string | null;
	usable_on: string[] | null;
	description: string;
	/** Only in a list of parts, which can mix manuals and figures. */
	manual?: string;
	figure?: string | null;
}

export interface FigureView {
	kind: 'figure';
	manual: ManualRef;
	url: string | null;
	figure: string;
	title: string;
	sheet: number;
	sheets: number;
	page: number;
	/** Null when the drawing is withheld, or the API does not know where the website is. */
	image: string | null;
	view_box: Bbox;
	drawn: Bbox;
	callouts: {
		label: string;
		item: string;
		bbox: Bbox;
		points: [number, number][];
		/** Ids of rows in `parts`. */
		parts: string[];
	}[];
	parts: Part[];
	/** Item numbers that the model asked to have lit. */
	highlight: string[];
}

export interface PartsView {
	kind: 'parts';
	title: string;
	url: string | null;
	parts: Part[];
}

export interface ChecklistView {
	kind: 'checklist';
	manual: ManualRef;
	url: string | null;
	title: string;
	page: number;
	notices: { severity: string; text: string }[];
	/** The table's rows. Those under a heading are deeper than it. */
	lines: (
		| { kind: 'heading' | 'note'; depth: number; text: string }
		| { kind: 'step'; depth: number; id: string; text: string; frequency: string }
	)[];
	frequencies: string[];
	/** The interval that the model asked for. */
	frequency: string | null;
}

export type ViewData = FigureView | PartsView | ChecklistView;
