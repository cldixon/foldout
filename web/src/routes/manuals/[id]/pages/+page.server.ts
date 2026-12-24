import { redirect } from '@sveltejs/kit';
import { pageHref } from '#lib/manual.ts';
import type { PageServerLoad } from './$types';

/** The Pages tab opens the reader at the start. */
export const load: PageServerLoad = ({ params }) => redirect(307, pageHref(params.id, 1));
