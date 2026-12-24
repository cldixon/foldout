import { error, json } from '@sveltejs/kit';
import { isBlockId } from '#lib/jobs.ts';
import { noticesFor } from '#lib/server/notices.ts';
import type { RequestHandler } from './$types';

/** The warnings and cautions that apply to some blocks, for a job, which only the browser holds. */
export const GET: RequestHandler = async ({ fetch, url }) => {
	const ids = [...new Set((url.searchParams.get('ids') ?? '').split(',').filter(Boolean))];
	if (ids.length > 50 || !ids.every(isBlockId)) error(400, 'Give up to 50 block ids.');
	return json(await noticesFor(fetch, ids));
};
