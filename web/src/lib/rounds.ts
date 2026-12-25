import { isBlockId, line, lines, MANUAL_ID } from './jobs.ts';
import { pack, unpack } from './link.ts';

/**
 * A round: a list from a manual's schedule, worked through on a machine. This file is the part that
 * needs neither a browser nor a server, so that it can be tested alone.
 */

export interface Mark {
	/** Empty when the check was unmarked but its note is still there. */
	state: 'ok' | 'problem' | '';
	note: string;
}

export const MAX_CHECK_NOTE = 500;
export const MAX_NAME = 80;

/** Marks from storage, by the ids of their tasks. Before there were problems it was a list of ids. */
export function readMarks(value: unknown): Record<string, Mark> {
	const marks: Record<string, Mark> = {};
	if (Array.isArray(value)) {
		for (const id of value) marks[String(id)] = { state: 'ok', note: '' };
	} else if (typeof value === 'object' && value !== null) {
		for (const [id, mark] of Object.entries(value)) {
			const read = readMark(mark);
			if (read) marks[id] = read;
		}
	}
	return marks;
}

function readMark(value: unknown): Mark | null {
	if (typeof value !== 'object' || value === null) return null;
	const { state, note } = value as Record<string, unknown>;
	const read: Mark = {
		state: state === 'ok' || state === 'problem' ? state : '',
		// Not trimmed: someone may still be typing it.
		note: typeof note === 'string' ? note.slice(0, MAX_CHECK_NOTE) : ''
	};
	return read.state || read.note ? read : null;
}

/** A round that was started on this device. Its marks are kept apart, by task. */
export interface Round {
	/** The address of the list. */
	href: string;
	manualId: string;
	revision: string;
	manual: string;
	/** What the list is of, such as "Every week · Table 3-1. Diesel engine". */
	about: string;
	tasks: string[];
	machine: string;
	by: string;
	/** When it was last changed. */
	at: number;
}

export function readRound(value: unknown): Round | null {
	if (typeof value !== 'object' || value === null) return null;
	const v = value as Record<string, unknown>;
	if (typeof v.manualId !== 'string' || !MANUAL_ID.test(v.manualId)) return null;
	if (typeof v.href !== 'string' || !v.href.startsWith('/manuals/')) return null;
	const text = (given: unknown, max = 300) => (typeof given === 'string' ? given.slice(0, max) : '');
	return {
		href: v.href,
		manualId: v.manualId,
		revision: text(v.revision),
		manual: text(v.manual),
		about: text(v.about),
		tasks: Array.isArray(v.tasks) ? v.tasks.filter(isBlockId) : [],
		machine: text(v.machine, MAX_NAME),
		by: text(v.by, MAX_NAME),
		at: typeof v.at === 'number' && Number.isFinite(v.at) ? v.at : 0
	};
}

export interface Progress {
	total: number;
	checked: number;
	problems: number;
}

export function progressOf(tasks: string[], marks: Record<string, Mark>): Progress {
	const states = tasks.map((id) => marks[id]?.state).filter(Boolean);
	return {
		total: tasks.length,
		checked: states.length,
		problems: states.filter((state) => state === 'problem').length
	};
}

/** "3 of 6 checked, 1 problem" */
export function progressText({ total, checked, problems }: Progress): string {
	const found = problems === 1 ? ', 1 problem' : problems > 1 ? `, ${problems} problems` : '';
	return `${checked} of ${total} checked${found}`;
}

// Sending. The link holds the words of every task, so that it still says what was checked after the
// manual has been read again.

export interface Check extends Mark {
	id: string;
	text: string;
}

export interface SentRound {
	manualId: string;
	manual: string;
	revision: string;
	about: string;
	machine: string;
	by: string;
	at: number;
	checks: Check[];
}

const VERSION = 1;
const STATES = ['', 'ok', 'problem'] as const;

export function encodeRound(round: SentRound): string {
	return pack([
		VERSION,
		round.manualId,
		round.manual,
		round.revision,
		round.about,
		round.machine,
		round.by,
		round.at,
		round.checks.map((c) => {
			const check = [c.id.slice('blk_'.length), c.text, STATES.indexOf(c.state)];
			return c.note.trim() ? [...check, c.note.trim()] : check;
		})
	]);
}

/** A round from a link, or null. One bad check makes the whole link bad, because none may go missing. */
export function decodeRound(encoded: string): SentRound | null {
	const packed = unpack(encoded);
	if (!Array.isArray(packed) || packed[0] !== VERSION) return null;
	const [, manualId, manual, revision, about, machine, by, at, list] = packed;
	if (typeof manualId !== 'string' || !MANUAL_ID.test(manualId)) return null;
	if (!Array.isArray(list) || list.length === 0) return null;
	const checks: Check[] = [];
	for (const item of list) {
		if (!Array.isArray(item)) return null;
		const id = `blk_${item[0]}`;
		const text = line(item[1], 5000);
		const state = STATES[item[2]];
		if (!isBlockId(id) || !text || state === undefined) return null;
		checks.push({ id, text, state, note: lines(item[3], MAX_CHECK_NOTE) });
	}
	return {
		manualId,
		manual: line(manual),
		revision: line(revision),
		about: line(about),
		machine: line(machine, MAX_NAME),
		by: line(by, MAX_NAME),
		at: typeof at === 'number' && Math.abs(at) < 8.64e15 ? at : 0,
		checks
	};
}
