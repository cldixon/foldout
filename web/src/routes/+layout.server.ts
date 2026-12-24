import { API_PUBLIC_URL, API_URL } from '$app/env/private';
import { api } from '#lib/server/api.ts';
import type { ManualSummary } from '#lib/types.ts';
import type { LayoutServerLoad } from './$types';

/** The library, which the search palette and the home page both list. */
export const load: LayoutServerLoad = async ({ fetch }) => ({
	manuals: await api<ManualSummary[]>(fetch, ['manuals']),
	mcpUrl: mcpUrl()
});

/**
 * Where agents connect. The site may reach the API by an address that only works inside the
 * host, and that one must not be shown as if anyone could use it.
 */
function mcpUrl(): string | null {
	const base = API_PUBLIC_URL || API_URL;
	const { hostname } = new URL(base);
	if (!API_PUBLIC_URL && /\.internal$|\.local$/.test(hostname)) return null;
	return new URL('mcp', base).href;
}
