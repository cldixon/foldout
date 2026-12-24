import { json } from '@sveltejs/kit';
import { api } from '#lib/server/api.ts';
import { manualName } from '#lib/manual.ts';
import type { Manual } from '#lib/types.ts';
import type { RequestHandler } from './$types';

/** A manual's scanned pages, for the source drawer, which can open over any page of the site. */
export const GET: RequestHandler = async ({ fetch, params }) => {
	const manual = await api<Manual>(fetch, ['manuals', params.id]);
	return json(
		{ name: manualName(manual), pages: manual.document.pages },
		{ headers: { 'cache-control': 'private, max-age=300' } }
	);
};
