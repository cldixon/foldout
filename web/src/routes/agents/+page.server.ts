import { API_URL } from '$app/env/private';
import type { PageServerLoad } from './$types';

interface Tool {
	name: string;
	title: string;
	description: string;
}

/**
 * The tools that the library's MCP server offers, asked of the server itself so that this page
 * cannot drift from it. `live` is false when it could not be reached.
 */
export const load: PageServerLoad = async ({ fetch }) => {
	try {
		const response = await fetch(new URL('mcp', API_URL), {
			method: 'POST',
			headers: { 'content-type': 'application/json', accept: 'application/json, text/event-stream' },
			body: JSON.stringify({ jsonrpc: '2.0', id: 1, method: 'tools/list' }),
			signal: AbortSignal.timeout(5000)
		});
		if (!response.ok) throw new Error(String(response.status));
		const text = await response.text();
		// The answer is JSON, or one event of a stream whose data line is that JSON.
		const body = JSON.parse(text.startsWith('{') ? text : (text.match(/^data: (.+)$/m)?.[1] ?? ''));
		const tools: Tool[] = body.result.tools.map(
			(tool: { name: string; description?: string; annotations?: { title?: string } }) => ({
				name: tool.name,
				title: tool.annotations?.title ?? tool.name,
				description: tool.description ?? ''
			})
		);
		const ORDER = ['list_manuals', 'search', 'get_section', 'get_figure', 'resolve_part'];
		const rank = (name: string) => (ORDER.indexOf(name) + 1 || ORDER.length + 1);
		return { live: true, tools: tools.sort((a, b) => rank(a.name) - rank(b.name)) };
	} catch (cause) {
		console.error('MCP tools/list failed', cause);
		return { live: false, tools: [] as Tool[] };
	}
};
