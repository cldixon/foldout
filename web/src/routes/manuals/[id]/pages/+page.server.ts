import { redirect } from '@sveltejs/kit';
import { resolve } from '$app/paths';
import type { PageServerLoad } from './$types';

/** "Pages" was a tab once. Reading starts from the Read tab now. */
export const load: PageServerLoad = ({ params }) =>
	redirect(308, resolve('/manuals/[id]/read', { id: params.id }));
