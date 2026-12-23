import { api } from '#lib/server/api.ts';
import type { Manual } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch }) => ({
	manuals: await api<Manual[]>(fetch, ['manuals'])
});
