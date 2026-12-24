import { untrack } from 'svelte';

/**
 * The tasks that were ticked off on this device, by the ids of their blocks. There are no accounts
 * yet, so they live in the browser's own storage. Another revision of a manual starts afresh.
 */
export const ticks = $state<{ done: Record<string, true>; ready: boolean }>({
	done: {},
	ready: false
});

let key = '';

function stored(): Record<string, true> {
	try {
		const list = JSON.parse(localStorage.getItem(key) ?? '[]');
		return Array.isArray(list) ? Object.fromEntries(list.map((id) => [String(id), true])) : {};
	} catch {
		return {};
	}
}

/** Reads the ticks of a manual. Pages call this once they are in the browser. */
export function loadTicks(manualId: string, revision: string) {
	untrack(() => {
		key = `foldout:ticks:${manualId}:${revision}`;
		ticks.done = stored();
		ticks.ready = true;
	});
}

/** Reads them again when another tab has changed them. */
export function ticksChanged(event: StorageEvent) {
	if (event.key === key || event.key === null) ticks.done = stored();
}

export function setTicks(ids: string[], done: boolean) {
	for (const id of ids) {
		if (done) ticks.done[id] = true;
		else delete ticks.done[id];
	}
	try {
		const list = Object.keys(ticks.done);
		if (list.length > 0) localStorage.setItem(key, JSON.stringify(list));
		else localStorage.removeItem(key);
	} catch {
		// Storage can be full or switched off. The ticks then last as long as the tab.
	}
}
