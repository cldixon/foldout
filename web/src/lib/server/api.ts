import { API_URL } from '$app/env/private';
import { error } from '@sveltejs/kit';

/** Reads from the Foldout API, turning its errors into error pages. */
export async function api<T>(
	fetch: typeof globalThis.fetch,
	path: string[],
	params: Record<string, string | number | undefined> = {}
): Promise<T> {
	const url = new URL(`v1/${path.map(encodeURIComponent).join('/')}`, API_URL);
	for (const [name, value] of Object.entries(params)) {
		if (value !== undefined) url.searchParams.set(name, String(value));
	}
	let response: Response;
	try {
		response = await fetch(url, { signal: AbortSignal.timeout(10_000) });
	} catch (cause) {
		console.error('API request failed', url.pathname, cause);
		error(503, 'The manual library is not reachable right now.');
	}
	if (response.status === 404) error(404, 'Not found');
	if (!response.ok) {
		console.error('API returned', response.status, url.pathname);
		error(502, 'The manual library could not answer that request.');
	}
	return response.json();
}
