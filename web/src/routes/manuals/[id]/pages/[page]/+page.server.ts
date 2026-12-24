import { redirect } from '@sveltejs/kit';
import { sourcePageHref } from '#lib/manual.ts';
import type { PageServerLoad } from './$types';

/** The address that scanned pages had before the reader was built around the manual's own headings. */
export const load: PageServerLoad = ({ params, url }) =>
	redirect(308, sourcePageHref(params.id, Number(params.page) || 1, url.searchParams.get('block') ?? undefined));
