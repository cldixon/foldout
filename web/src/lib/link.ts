/**
 * Putting what someone made into a link and reading it back. It goes after the "#", which browsers
 * do not send to the server.
 */

/** Far more than any real job or round. It keeps a made-up link from stalling the page. */
const MAX_LINK = 500_000;

export function pack(value: unknown): string {
	let binary = '';
	for (const byte of new TextEncoder().encode(JSON.stringify(value))) {
		binary += String.fromCharCode(byte);
	}
	return btoa(binary).replaceAll('+', '-').replaceAll('/', '_').replace(/=+$/, '');
}

/** What was packed, or undefined when the link was cut short or is not one of these. */
export function unpack(encoded: string): unknown {
	if (!encoded || encoded.length > MAX_LINK || !/^[A-Za-z0-9_-]+$/.test(encoded)) return undefined;
	try {
		const binary = atob(encoded.replaceAll('-', '+').replaceAll('_', '/'));
		const bytes = Uint8Array.from(binary, (c) => c.charCodeAt(0));
		return JSON.parse(new TextDecoder('utf-8', { fatal: true }).decode(bytes));
	} catch {
		return undefined;
	}
}
