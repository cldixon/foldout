import { api } from '#lib/server/api.ts';
import type { ManualSummary } from '#lib/types.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch }) => ({
	manuals: await api<ManualSummary[]>(fetch, ['manuals'])
});
