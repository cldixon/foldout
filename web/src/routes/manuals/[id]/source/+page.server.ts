import { redirect } from '@sveltejs/kit';
import { sourcePageHref } from '#lib/manual.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = ({ params }) => redirect(307, sourcePageHref(params.id, 1));
