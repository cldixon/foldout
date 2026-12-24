import type { SourceRegion } from '#lib/types.ts';

/** What the source drawer shows: a scanned page, with the regions that something was read from. */
export interface SourceView {
	manualId: string;
	page: number;
	regions: SourceRegion[];
	/** What the regions are, such as "Table 3-1". */
	label?: string;
	/** The address of the content itself, for "Copy link". */
	link?: string;
}

/** The panels that open over any page. */
export const ui = $state<{ source: SourceView | null; palette: boolean }>({
	source: null,
	palette: false
});

export function showSource(view: SourceView) {
	ui.palette = false;
	ui.source = view;
}

export function openPalette() {
	ui.source = null;
	ui.palette = true;
}
