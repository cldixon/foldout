// The shapes in /schema, limited to the fields that the site uses.

/** Left, top, right, bottom in PDF points, from the top left of the page. */
export type Bbox = [number, number, number, number];

export interface Anchor {
	page: number;
	bbox: Bbox;
}

export interface Link {
	type: string;
	/** Null when the manual refers to something that was not found. */
	target: string | null;
	ref?: string;
}

/** What the parser decided about a block. `data` depends on the type. */
export interface Annotation<Data = Record<string, unknown>> {
	block_id: string;
	document_id: string;
	key: string;
	type: string;
	parent_id: string | null;
	anchor: Anchor;
	continued?: Anchor[];
	links: Link[];
	data: Data;
}

/** The manual's own words. */
export interface Content {
	text: string;
	fields?: { description?: string; notes?: string[]; cells?: string[] };
}

export interface Block<Data = Record<string, unknown>> {
	annotation: Annotation<Data>;
	content: Content | null;
}

export interface FigureData {
	figure: string;
	title: string;
	sheets: number;
}

export interface SheetData {
	figure: string;
	sheet: number;
	sheets: number;
	/** Null when the drawing is withheld. */
	image: string | null;
	view_box: Bbox;
}

export interface CalloutData {
	item: string;
	part_of: boolean;
	targets: { point: [number, number] }[];
}

export interface PartRowData {
	figure?: string;
	item: string;
	indent: number;
	quantity: string | null;
	part_number: string;
	cagec: string;
	nsns: string[];
	usable_on?: string[];
}

export interface FigureSheet {
	figure: Block<FigureData>;
	sheet: Block<SheetData>;
	callouts: Block<CalloutData>[];
	part_rows: Block<PartRowData>[];
}

export interface ResolvedLink {
	type: string;
	direction: 'in' | 'out';
	ref: string | null;
	annotation: Annotation | null;
	content: Content | null;
}

export interface BlockDetail extends Block {
	ancestors: Block[];
	/** Warnings printed earlier that apply to this block. */
	notices: Block[];
	children: Block[];
	links: ResolvedLink[];
}

export interface PageInfo {
	page: number;
	width: number;
	height: number;
	image: string | null;
	public: boolean;
	reason?: string;
}

export interface ManualSummary {
	id: string;
	document: {
		title: string;
		short_title?: string;
		revision: string;
		revision_label?: string;
		publisher?: string;
		identifiers: { system: string; value: string }[];
		source: { page_count: number };
		rights: { status: string; basis?: string; distribution_statement?: string };
		equipment?: { model: string; description: string; nsn?: string }[];
		/** How many blocks of each type the manual has. */
		block_counts?: Record<string, number>;
	};
}

/** A heading of the manual, as the contents list shows it. */
export interface Section {
	id: string;
	parent: string | null;
	/** 0 for a part of the manual that the parser named, then 1 for chapters, and so on. */
	level: number;
	label: string;
	page: number;
}

export interface FigureSummary {
	id: string;
	figure: string;
	title: string;
	sheets: number;
	page: number;
}

export interface Manual extends ManualSummary {
	document: ManualSummary['document'] & { pages: PageInfo[] };
}

export interface SearchHit extends Block {
	manual_title: string;
	snippet: { text: string; hit: boolean }[];
	matched: 'identifier' | 'identifier_prefix' | 'text';
}
