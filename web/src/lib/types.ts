/** What the parser decided about a block. */
export interface Annotation {
	id: string;
	type: string;
	parent_id?: string | null;
	order: number;
	anchor?: { page: number; bbox?: [number, number, number, number] } | null;
	links?: { type: string; target: string }[];
	trust?: string;
}

/** The manual's own words. Each block type adds its own fields. */
export interface Content {
	block_id: string;
	tenant_id: string;
	text?: string | null;
	[field: string]: unknown;
}

export interface Block {
	manual_id: string;
	annotation: Annotation;
	content: Content | null;
}

export interface ResolvedLink {
	type: string;
	direction: 'in' | 'out';
	block_id: string;
	annotation: Annotation | null;
	content: Content | null;
}

export interface BlockDetail extends Block {
	ancestors: Block[];
	children: Block[];
	links: ResolvedLink[];
}

export interface Manual {
	id: string;
	title: string;
	revision: string | null;
	license: string;
	source_url: string | null;
	page_count: number | null;
	block_count: number;
}

export interface SearchHit extends Block {
	content: Content;
	manual_title: string;
	snippet: { text: string; hit: boolean }[];
	matched: 'identifier' | 'identifier_prefix' | 'text';
}
