import { API_URL } from '$app/env/private';
import type { RequestHandler } from './$types';

const PASSED_ON = [
	'cache-control',
	'content-security-policy',
	'content-type',
	'etag',
	'x-content-type-options'
];

/** Page images and drawings, passed on from the API. */
export const GET: RequestHandler = async ({ params, request }) => {
	const path = params.path.split('/').map(encodeURIComponent).join('/');
	const url = new URL(`v1/manuals/${encodeURIComponent(params.id)}/assets/${path}`, API_URL);
	const known = request.headers.get('if-none-match');
	const response = await fetch(url, {
		headers: known ? { 'if-none-match': known } : {},
		signal: AbortSignal.timeout(10_000)
	});
	const headers = new Headers();
	for (const name of PASSED_ON) {
		const value = response.headers.get(name);
		if (value && (response.ok || response.status === 304)) headers.set(name, value);
	}
	return new Response(response.ok ? response.body : null, { status: response.status, headers });
};
