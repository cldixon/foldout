import { resolve } from '$app/paths';

/** Where a common part is listed. */
export interface PartPlace {
	manual_id: string;
	manual_title: string;
	block_id: string;
	page: number;
	/** Null for the list of bulk items. */
	figure: string | null;
	figure_title: string | null;
	item: string;
	quantity: string | null;
}

export interface CommonPart {
	part_number: string;
	description: string;
	nsns: string[];
	cagecs: string[];
	manuals: number;
	figures: number;
	rows: number;
	/** The quantities that are numbers, added up. Null when none is. */
	quantity: number | null;
	rows_without_quantity: number;
	places: PartPlace[];
}

/** What `GET /v1/connections/parts` returns: the first of `total` parts. */
export interface CommonParts {
	total: number;
	parts: CommonPart[];
}

/** One of what `GET /v1/connections/publications` returns. */
export interface Publication {
	name: string;
	/** Null when the library does not have it. */
	manual: { id: string; title: string } | null;
	passages: number;
	manuals: number;
	/** The first of the passages. */
	citations: {
		manual_id: string;
		manual_title: string;
		block_id: string;
		page: number | null;
		snippet: { text: string; hit: boolean }[];
	}[];
}

export function connectionsHref(manualId?: string): string {
	const path = resolve('/connections');
	return manualId ? `${path}?${new URLSearchParams({ manual: manualId })}` : path;
}

export const missing = (publications: Publication[]) => publications.filter((p) => !p.manual);
