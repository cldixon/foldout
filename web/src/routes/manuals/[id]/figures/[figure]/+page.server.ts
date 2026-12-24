import { redirect } from '@sveltejs/kit';
import { figureHref } from '#lib/manual.ts';
import type { PageServerLoad } from './$types';

/** A figure opens at its first sheet. */
export const load: PageServerLoad = ({ params }) =>
	redirect(307, figureHref(params.id, params.figure));
