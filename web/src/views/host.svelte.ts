import { App, applyDocumentTheme } from '@modelcontextprotocol/ext-apps/app-with-deps';
import type { ViewData } from './types.ts';

/** Where the server puts what the view draws. The same key is in `api/src/views.rs`. */
const DATA_KEY = 'foldout/view';

/** The tool that this view is for, which the server writes in the page. */
export const TOOL = document.documentElement.dataset.tool ?? '';

type Result = Awaited<ReturnType<App['callServerTool']>>;
type Arguments = Record<string, unknown>;

const app = new App(
	{ name: 'Foldout', version: '1.0.0' },
	{ availableDisplayModes: ['inline', 'fullscreen'] }
);

/** The chat that the view is in: what it can do, and what it has given the view. */
export const host = $state({
	data: null as ViewData | null,
	/** Whether there is nothing to show. The model gets the reason from the tool. */
	failed: false,
	fullscreen: false,
	can: { fullscreen: false, links: false, message: false },
	/** The space that the chat's own controls cover. */
	insets: { top: 0, right: 0, bottom: 0, left: 0 }
});

let given: Arguments = {};
let restored: Record<string, unknown> | null = null;

const textOf = (result: Result) =>
	result.content.map((block) => (block.type === 'text' ? block.text : '')).join('\n');

/** Asks the server for a view's data, by way of the chat. */
export async function load(tool: string, args: Arguments): Promise<ViewData> {
	const result = await app.callServerTool({ name: tool, arguments: { ...args, for_view: true } });
	if (result.isError) throw new Error(textOf(result));
	return JSON.parse(textOf(result));
}

async function receive(result: Result) {
	try {
		if (result.isError) throw new Error(textOf(result));
		// Not every client passes `_meta` on.
		const data = result._meta?.[DATA_KEY] as ViewData | undefined;
		host.data = data ?? (await load(TOOL, given));
	} catch (error) {
		console.error(error);
		host.failed = true;
	}
}

function follow(context: ReturnType<App['getHostContext']>) {
	if (context?.theme) applyDocumentTheme(context.theme);
	if (context?.displayMode) host.fullscreen = context.displayMode === 'fullscreen';
	if (context?.availableDisplayModes) {
		host.can.fullscreen = context.availableDisplayModes.includes('fullscreen');
	}
	if (context?.safeAreaInsets) host.insets = context.safeAreaInsets;
}

export async function connect() {
	app.ontoolinput = (input) => (given = input.arguments ?? {});
	app.ontoolresult = receive;
	app.ontoolcancelled = () => (host.failed = true);
	app.onhostcontextchanged = follow;
	await app.connect();
	const can = app.getHostCapabilities();
	host.can.links = can?.openLinks !== undefined;
	host.can.message = can?.message !== undefined;
	restored = app.getHostContext()?.viewState ?? null;
	follow(app.getHostContext());
}

export async function toggleFullscreen() {
	const { mode } = await app.requestDisplayMode({ mode: host.fullscreen ? 'inline' : 'fullscreen' });
	host.fullscreen = mode === 'fullscreen';
}

export const openLink = (url: string) => app.openLink({ url });

/** Says something in the chat as the reader, which the model answers. */
export const say = (text: string) =>
	app.sendMessage({ role: 'user', content: [{ type: 'text', text }] });

let telling: ReturnType<typeof setTimeout>;

/** Lets the model know what the reader did here, for when they next write. */
export function tell(text: string) {
	if (!app.getHostCapabilities()?.updateModelContext) return;
	clearTimeout(telling);
	telling = setTimeout(
		() => app.updateModelContext({ content: [{ type: 'text', text }] }).catch(() => {}),
		300
	);
}

/** What `keep` saved the last time that this view was open. */
export const kept = () => restored;

let keeping: ReturnType<typeof setTimeout>;

/** Saves the reader's work with the chat, where the chat can do that. */
export function keep(state: Record<string, unknown>) {
	const can = app.getHostCapabilities()?.viewState;
	if (!can || can.readOnly) return;
	clearTimeout(keeping);
	keeping = setTimeout(() => app.setViewState(state).catch(() => {}), 500);
}
