import { untrack } from 'svelte';
import { progressOf, readMarks, readRound, type Mark, type Progress, type Round } from '#lib/rounds.ts';

/**
 * The rounds on this device: the marks on each manual's tasks, by the ids of their blocks, and the
 * lists that were being worked through. There are no accounts yet, so they live in the browser's own
 * storage. Another revision of a manual starts afresh.
 */
export const marks = $state<{ of: Record<string, Mark>; ready: boolean }>({ of: {}, ready: false });

export const rounds = $state<{
	list: (Round & { progress: Progress })[];
	/** True when the browser refused to keep the last change. */
	unsaved: boolean;
}>({ list: [], unsaved: false });

const ROUNDS = 'foldout:rounds';
const KEEP = 50;
let key = '';

const marksKey = (manualId: string, revision: string) => `foldout:ticks:${manualId}:${revision}`;

function parsed(name: string): unknown {
	try {
		return JSON.parse(localStorage.getItem(name) ?? 'null');
	} catch {
		return null;
	}
}

function storedRounds(): Round[] {
	const list = parsed(ROUNDS);
	return (Array.isArray(list) ? list : []).map(readRound).filter((round) => round !== null);
}

/** Reads the rounds. Pages call this once they are in the browser. */
export function loadRounds() {
	untrack(() => {
		rounds.list = storedRounds()
			.map((round) => {
				const own = marksKey(round.manualId, round.revision);
				return { ...round, progress: progressOf(round.tasks, readMarks(parsed(own))) };
			})
			.sort((a, b) => b.at - a.at);
	});
}

/** Reads the marks of a manual, and the rounds. */
export function loadMarks(manualId: string, revision: string) {
	untrack(() => {
		key = marksKey(manualId, revision);
		marks.of = readMarks(parsed(key));
		marks.ready = true;
	});
	loadRounds();
}

/** Reads them again when another tab has changed them. */
export function roundsChanged(event: StorageEvent) {
	if (key && (event.key === key || event.key === null)) marks.of = readMarks(parsed(key));
	if (event.key === ROUNDS || event.key === null || event.key.startsWith('foldout:ticks:')) loadRounds();
}

function keep(name: string, value: object, empty: boolean) {
	try {
		if (empty) localStorage.removeItem(name);
		else localStorage.setItem(name, JSON.stringify(value));
		rounds.unsaved = false;
	} catch {
		// Storage can be full or switched off. The marks then last as long as the tab.
		rounds.unsaved = true;
	}
}

/** Marks a task of the open list. Without a mark or a note, nothing is kept of it. */
export function setMark(round: Omit<Round, 'at'>, id: string, change: Partial<Mark>) {
	const mark: Mark = { ...(marks.of[id] ?? { state: '', note: '' }), ...change };
	if (mark.state || mark.note.trim()) marks.of[id] = mark;
	else delete marks.of[id];
	keep(key, marks.of, Object.keys(marks.of).length === 0);
	saveRound(round);
}

/** Keeps the open list among the rounds for as long as there is something to go back to. */
export function saveRound(round: Omit<Round, 'at'>) {
	const others = storedRounds().filter((r) => r.href !== round.href);
	const started = round.machine || round.by || round.tasks.some((id) => marks.of[id]);
	const list = started ? [{ ...round, at: Date.now() }, ...others].slice(0, KEEP) : others;
	keep(ROUNDS, list, list.length === 0);
	loadRounds();
}

/** Takes every mark off a list, for the next time that it is done. */
export function startAgain(round: Omit<Round, 'at'>) {
	for (const id of round.tasks) delete marks.of[id];
	keep(key, marks.of, Object.keys(marks.of).length === 0);
	saveRound({ ...round, by: '', machine: '' });
}
