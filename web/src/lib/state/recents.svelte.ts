import { untrack } from 'svelte';

const browser = typeof window !== 'undefined';

/**
 * What was opened lately on this device. The library has no accounts yet, so this lives in the
 * browser's own storage and nowhere else.
 */
export interface Recent {
	href: string;
	title: string;
	/** What it is and where, such as "Figure · 60 kW generator parts catalog". */
	detail: string;
	kind: 'manual' | 'section' | 'figure' | 'part';
	manualId?: string;
	at: number;
}

const KEY = 'foldout:recent';
const KEEP = 24;

function stored(): Recent[] {
	if (!browser) return [];
	try {
		const list = JSON.parse(localStorage.getItem(KEY) ?? '[]');
		return Array.isArray(list) ? list.filter((item) => item && typeof item.href === 'string') : [];
	} catch {
		return [];
	}
}

export const recents = $state<{ list: Recent[]; ready: boolean }>({ list: [], ready: false });

/** Reads the list. Pages call this once they are in the browser, so the server's page matches. */
export function loadRecents() {
	untrack(() => {
		recents.list = stored();
		recents.ready = true;
	});
}

export function visit(item: Omit<Recent, 'at'>) {
	if (!browser) return;
	const list = [{ ...item, at: Date.now() }, ...stored().filter((r) => r.href !== item.href)].slice(
		0,
		KEEP
	);
	// Pages call this from an effect, which must not come to depend on the list it writes.
	untrack(() => {
		recents.list = list;
		recents.ready = true;
	});
	try {
		localStorage.setItem(KEY, JSON.stringify(list));
	} catch {
		// Storage can be full or switched off. The list then lasts as long as the tab.
	}
}

export function forgetRecents() {
	recents.list = [];
	try {
		localStorage.removeItem(KEY);
	} catch {
		// Nothing to forget.
	}
}

/** "5 min ago", "yesterday", "12 Mar". */
export function ago(at: number, now = Date.now()): string {
	const minutes = Math.round((now - at) / 60_000);
	if (minutes < 1) return 'just now';
	if (minutes < 60) return `${minutes} min ago`;
	const hours = Math.round(minutes / 60);
	if (hours < 24) return `${hours} h ago`;
	const days = Math.round(hours / 24);
	if (days === 1) return 'yesterday';
	if (days < 7) return `${days} days ago`;
	return new Date(at).toLocaleDateString('en', { day: 'numeric', month: 'short' });
}
