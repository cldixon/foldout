import { error, redirect } from '@sveltejs/kit';
import { readHref } from '#lib/manual.ts';
import type { PageServerLoad } from './$types';

/** The Read tab opens the manual at its first heading. */
export const load: PageServerLoad = async ({ params, parent }) => {
	const { firstUnit } = await parent();
	if (!firstUnit) error(404, 'Nothing was read from this manual.');
	redirect(307, readHref(params.id, firstUnit));
};
