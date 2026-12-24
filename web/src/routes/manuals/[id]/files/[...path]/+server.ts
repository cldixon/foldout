import { promisify } from 'node:util';
import { gzip } from 'node:zlib';
import { API_URL } from '$app/env/private';
import { acceptsGzip } from '#lib/server/encoding.ts';
import type { RequestHandler } from './$types';

const PASSED_ON = [
	'cache-control',
	'content-security-policy',
	'content-type',
	'etag',
	'x-content-type-options'
];

const compress = promisify(gzip);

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
	// A drawing is text, and nothing between here and the reader compresses it: a large one would
	// take a phone seconds, and hold up the page's scripts. The other pictures are compressed as is.
	if (headers.get('content-type')?.startsWith('image/svg+xml')) {
		headers.set('vary', 'accept-encoding');
		if (acceptsGzip(request.headers.get('accept-encoding'))) {
			headers.set('content-encoding', 'gzip');
			const etag = headers.get('etag');
			// Weak, because the bytes are not those that the tag was made from.
			if (etag && !etag.startsWith('W/')) headers.set('etag', `W/${etag}`);
			const body = await compress(await response.arrayBuffer());
			return new Response(new Uint8Array(body), { status: response.status, headers });
		}
	}
	return new Response(response.ok ? response.body : null, { status: response.status, headers });
};
