// The shapes in /schema, limited to the fields that the site uses.
import type { SmrCodes } from './smr';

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
	/** How far the parse has been checked: "ai_parsed" until a person verifies it. */
	trust?: string;
	revision?: string;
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
	/** Source, maintenance and recoverability codes, by service. `smr.ts` reads them. */
	smr?: SmrCodes;
	/** The figure that shows what this part is made of. */
	see_figure?: string;
	/** The bulk stock to make it from, as printed. */
	make_from?: { part_number: string; cagec: string; amount?: string };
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
	/** When this revision was loaded into the library. */
	ingested_at?: string;
	document: {
		title: string;
		short_title?: string;
		revision: string;
		revision_label?: string;
		published?: string;
		publisher?: string;
		/** The kind of manual, such as "military-parts-catalog". */
		family?: string;
		schema_version?: string;
		identifiers: { system: string; value: string }[];
		source: { page_count: number; sha256?: string; visibility?: string };
		rights: { status: string; basis?: string; distribution_statement?: string };
		equipment?: { model: string; description: string; nsn?: string; usable_on_code?: string }[];
		/** How many blocks of each type the manual has. */
		block_counts?: Record<string, number>;
	};
}

/** A heading of the manual, as the contents list shows it. */
export interface Section {
	id: string;
	key: string;
	parent: string | null;
	/** 0 for a part of the manual that the parser named, then 1 for chapters, and so on. */
	level: number;
	label: string;
	page: number;
}

/** A drawing that stands for a manual in a list: its picture and the part of it to show. */
export interface Cover {
	image: string;
	viewBox: Bbox;
	crop: Bbox;
}

export interface FigureSummary {
	id: string;
	figure: string;
	title: string;
	sheets: number;
	page: number;
	/** The first sheet's picture, null when it is withheld. */
	image: string | null;
	viewBox: Bbox | null;
	/** The part of the picture that the drawing is in. */
	crop: Bbox | null;
	/** The unit of the reader that the figure is printed in. */
	unit: string;
}

export interface Manual extends ManualSummary {
	document: ManualSummary['document'] & { pages: PageInfo[] };
}

export interface SearchHit extends Block {
	manual_title: string;
	snippet: { text: string; hit: boolean }[];
	matched: 'identifier' | 'identifier_prefix' | 'text';
	/** For a parts-list row or an index entry: the rows in the library under its number. */
	listed?: {
		times: number;
		/** Null when one of the rows fits every model. */
		usable_on: { manual: string; code: string }[] | null;
	};
}

/** A part whose number is one character off, from `GET /v1/parts/{number}/close`. */
export interface ClosePart {
	number: string;
	description: string;
}

/** A row that `GET /v1/parts/{number}` returns. */
export interface PartMatch extends Block<PartRowData> {
	manual_title: string;
}

/** Where a block is printed: one region for each page it runs over. */
export interface SourceRegion {
	page: number;
	bbox: Bbox;
}

/** A part of a manual that the reader shows as one page: a chapter, a parts group, an index. */
export interface UnitSummary {
	key: string;
	id: string;
	/** What is printed before the title, such as "CHAPTER 3". */
	eyebrow: string;
	title: string;
	page: number;
	/** True for parts that the parser named, such as the front matter. */
	implied: boolean;
	/** The headings one level down. */
	sections: { id: string; label: string; page: number }[];
}

export interface Reference {
	/** The words in the text that refer to something, such as "figure 2-1". */
	ref: string;
	/** Null when the manual refers to something that was not found. */
	href: string | null;
}

interface NodeBase {
	id: string;
	source: SourceRegion[];
}

export interface PartLine {
	id: string;
	manualId: string;
	/** Empty when the row is in no figure, and "BULK" for bulk items. */
	figure: string;
	smr?: Record<string, string>;
	item: string;
	indent: number;
	partNumber: string;
	cagec: string;
	nsns: string[];
	quantity: string | null;
	description: string;
	notes: string[];
	usableOn: string[];
	href: string;
	/** The figure view with this part lit, when a figure shows it. */
	inFigure: string | null;
	/** The rows of the assembly this part is listed under. */
	partOf: { id: string; partNumber: string }[];
	/** True when the manual lists what this part is made of, under it or in another figure. */
	assembly: boolean;
	/** The figure view that breaks this part down. */
	breakdown: { figure: string; href: string } | null;
	/** How to get it, in a few words, when it is not simply ordered from stock. */
	hint: string;
	source: SourceRegion[];
}

/** What the reader draws. The server builds these from a unit's blocks. */
export type ReaderNode =
	| (NodeBase & { kind: 'heading'; level: number; eyebrow: string; text: string })
	| (NodeBase & {
			kind: 'para';
			depth: number;
			marker: string;
			text: string;
			emphasis: boolean;
			term: string;
			grid: string[][] | null;
			refs: Reference[];
	  })
	| (NodeBase & { kind: 'notice'; severity: string; text: string })
	| (NodeBase & {
			kind: 'table';
			number: string;
			title: string;
			rows: {
				id: string;
				kind: string;
				depth: number;
				cells: string[];
				severity?: string;
				source: SourceRegion[];
			}[];
	  })
	| (NodeBase & {
			kind: 'figure';
			figure: string;
			title: string;
			href: string;
			callouts: number;
			sheets: { sheet: number; image: string | null; viewBox: Bbox; crop: Bbox; href: string }[];
	  })
	| (NodeBase & { kind: 'parts'; figure: string; title: string; href: string; rows: PartLine[] })
	| (NodeBase & {
			kind: 'index';
			by: string;
			entries: { id: string; number: string; refs: { label: string; href: string | null }[] }[];
	  })
	| (NodeBase & { kind: 'form'; text: string });
