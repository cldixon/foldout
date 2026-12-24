import {
	asPrinted,
	noteMarks,
	readFrequency,
	type Frequency,
	type Interval
} from '#lib/schedule.ts';
import type { Block, SourceRegion } from '#lib/types.ts';
import { blockHref, regions, unitOf, type ManualBlocks } from './library';

export interface TaskNotice {
	id: string;
	severity: string;
	text: string;
}

export interface Task {
	id: string;
	text: string;
	/** How often, as the manual prints it. */
	printed: string;
	/** How often in plain words, when the name of its group does not say all of it. */
	often: string;
	/** What the footnotes on it say. */
	notes: string[];
	href: string | null;
	source: SourceRegion[];
}

/** Tasks that stand under the same headings, after the same warnings. */
export interface TaskRun {
	/** The warnings that start to apply here. They also apply to the runs after this one. */
	notices: TaskNotice[];
	/** The heading rows and the lead-in rows over the tasks, from the outside in. */
	path: string[];
	tasks: Task[];
}

export interface TaskTable {
	key: string;
	label: string;
	href: string | null;
	runs: TaskRun[];
}

export interface TaskGroup {
	interval: Interval;
	count: number;
	tables: TaskTable[];
}

export interface IntervalCount {
	key: string;
	label: string;
	count: number;
}

export interface ScheduleFilter {
	/** The key of a table, such as "table-16-1". */
	equipment: string;
	/** The key of a heading row in that table. */
	part: string;
	/** The key of an interval, such as "6-months". */
	every: string;
	q: string;
}

interface Table {
	key: string;
	label: string;
	href: string | null;
	/** The chapter that the table is in. */
	unit: string;
	headings: { key: string; label: string }[];
}

interface Entry {
	task: Task;
	table: Table;
	interval: Interval;
	/** The keys of the heading rows over it. */
	under: string[];
	path: string[];
	notices: TaskNotice[];
	/** Everything that the text filter looks in, in small letters. */
	words: string;
}

const text = (value: unknown) => (typeof value === 'string' ? value : '');
const squeeze = (words: string) => words.toLowerCase().replace(/[^a-z0-9]/g, '');

const schedules = new WeakMap<ManualBlocks, Entry[]>();

/** Every row of the manual's tables that says how often to do it, in the order they are printed. */
function entries(data: ManualBlocks): Entry[] {
	let list = schedules.get(data);
	if (!list) {
		list = read(data);
		schedules.set(data, list);
	}
	return list;
}

function read(data: ManualBlocks): Entry[] {
	const { blocks } = data;
	const tables = new Map<string, { table: Table; footnotes: Map<string, string> }>();
	/** The warnings met so far under each block. One applies to what comes after it there. */
	const warned = new Map<string, TaskNotice[]>();
	const list: Entry[] = [];

	blocks.forEach((block, index) => {
		const { annotation, content } = block;
		const parent = annotation.parent_id ?? '';
		if (annotation.type === 'notice') {
			const notice = {
				id: annotation.block_id,
				severity: text(annotation.data.severity) || 'note',
				text: content?.text ?? ''
			};
			warned.set(parent, [...(warned.get(parent) ?? []), notice]);
			return;
		}
		if (annotation.type === 'table') {
			const unit = unitOf(data, annotation.block_id);
			const number = text(annotation.data.table);
			const title = text(annotation.data.title);
			tables.set(annotation.block_id, {
				table: {
					key: annotation.key,
					label: [number && `Table ${number}`, title].filter(Boolean).join('. ') || 'A table',
					href: blockHref(data, annotation.block_id),
					unit: unit ? [unit.eyebrow, unit.title].filter(Boolean).join(' ') : '',
					headings: []
				},
				footnotes: footnotes(blocks, index)
			});
			return;
		}
		if (annotation.type !== 'table_row') return;

		const above: Block[] = [];
		for (let up = blocks[data.at.get(parent) ?? -1]; up;) {
			above.unshift(up);
			up = blocks[data.at.get(up.annotation.parent_id ?? '') ?? -1];
		}
		const within = above.findLastIndex((b) => b.annotation.type === 'table');
		const found = tables.get(above[within]?.annotation.block_id ?? '');
		if (!found) return;
		const { table } = found;
		const title = squeeze(text(above[within].annotation.data.title));
		const says = (b: Block) => asPrinted(b.content?.fields?.cells?.[0] ?? b.content?.text ?? '');

		if (annotation.data.kind === 'heading') {
			// Most tables print their own title again as the first row.
			if (squeeze(says(block)) === title) return;
			table.headings.push({ key: annotation.key, label: says(block) });
			return;
		}
		const printed = text(annotation.data.frequency);
		if (!printed) return;

		const frequency: Frequency = readFrequency(printed);
		const rows = above.slice(within + 1);
		const path = rows.map(says).filter((label) => squeeze(label) !== title);
		const marks = new Set([
			...rows.flatMap((row) => noteMarks(row.content?.text ?? '')),
			...noteMarks(content?.fields?.cells?.[0] ?? ''),
			...frequency.notes
		]);
		const notes = Array.from(marks, (mark) => {
			const note = found.footnotes.get(mark) ?? 'See the footnote under the table.';
			return `${asPrinted(`^${mark}`)} ${note}`;
		});
		const task: Task = {
			id: annotation.block_id,
			text: says(block),
			printed: asPrinted(printed),
			often: frequency.label === frequency.interval.label ? '' : frequency.label,
			notes,
			href: blockHref(data, annotation.block_id),
			source: regions(block)
		};
		list.push({
			task,
			table,
			interval: frequency.interval,
			under: rows.map((row) => row.annotation.key),
			path,
			notices: above.flatMap((b) => warned.get(b.annotation.block_id) ?? []),
			words: [task.text, task.printed, frequency.label, ...notes, ...path, table.label, table.unit]
				.join(' ')
				.toLowerCase()
		});
	});
	return list;
}

/**
 * The footnotes of a table. They are printed under it, and were read as a paragraph that is only
 * the number and then one with the words.
 */
function footnotes(blocks: Block[], tableIndex: number): Map<string, string> {
	const notes = new Map<string, string>();
	const { parent_id } = blocks[tableIndex].annotation;
	let mark = '';
	for (const { annotation, content } of blocks.slice(tableIndex + 1)) {
		if (annotation.type === 'table' || annotation.type === 'section') break;
		if (annotation.type !== 'paragraph' || annotation.parent_id !== parent_id) continue;
		const words = (content?.text ?? '').trim();
		if (/^\d{1,2}$/.test(words)) mark = words;
		else {
			if (mark) notes.set(mark, asPrinted(words));
			mark = '';
		}
	}
	return notes;
}

function countIntervals(list: Entry[]): IntervalCount[] {
	const groups = Map.groupBy(list, (entry) => entry.interval.key);
	return Array.from(groups.values(), (group) => ({ ...group[0].interval, count: group.length }))
		.sort((a, b) => a.order - b.order)
		.map(({ key, label, count }) => ({ key, label, count }));
}

/** How many tasks the manual has at each interval, shortest first. Empty when it has none. */
export function scheduleCounts(data: ManualBlocks): IntervalCount[] {
	return countIntervals(entries(data));
}

/** A list up to this long is sent whole. A longer one is, once an interval or a table is chosen. */
const WHOLE = 100;
/** How many tasks of each interval stand for the rest until then. */
const FIRST = 5;

export function schedule(data: ManualBlocks, filter: ScheduleFilter) {
	const all = entries(data);
	const wanted = filter.q.toLowerCase().split(/\s+/).filter(Boolean);
	const said = (entry: Entry) => wanted.every((word) => entry.words.includes(word));
	const timed = (entry: Entry) => !filter.every || entry.interval.key === filter.every;
	const table = all.find((entry) => entry.table.key === filter.equipment)?.table;
	// Without a script, a heading can still be chosen when the table changes. It then means nothing.
	const part = table?.headings.find((heading) => heading.key === filter.part);
	const inTable = (entry: Entry) => !filter.equipment || entry.table === table;
	const inPart = (entry: Entry) => !part || entry.under.includes(part.key);

	const matching = all.filter((e) => inTable(e) && inPart(e) && timed(e) && said(e));
	const whole = Boolean(filter.every || table) || matching.length <= WHOLE;

	// Each choice counts what the other filters leave, so that none of them leads to an empty list.
	const byTable = Map.groupBy(
		all.filter((e) => (timed(e) && said(e)) || e.table === table),
		(entry) => entry.table
	);
	const equipment = Map.groupBy(
		Array.from(byTable, ([{ key, label, unit }, list]) => ({
			key,
			label,
			unit,
			count: list.filter((e) => timed(e) && said(e)).length
		})),
		(option) => option.unit
	);
	const inChosen = all.filter((e) => e.table === table && timed(e) && said(e));

	return {
		total: all.length,
		count: matching.length,
		/** Whether every matching task is in `groups`, or only the first of each interval. */
		whole,
		filter: { ...filter, part: part?.key ?? '' },
		chosen: { equipment: table?.label ?? '', part: part?.label ?? '' },
		equipment: Array.from(equipment, ([unit, tables]) => ({ unit, tables })),
		parts: (table?.headings ?? [])
			.map((heading) => ({
				...heading,
				count: inChosen.filter((e) => e.under.includes(heading.key)).length
			}))
			.filter((heading) => heading.count > 0 || heading.key === part?.key),
		intervals: countIntervals(all.filter((e) => inTable(e) && inPart(e) && said(e))),
		groups: groups(matching, whole ? Infinity : FIRST)
	};
}

function groups(list: Entry[], limit: number): TaskGroup[] {
	return Array.from(
		Map.groupBy(list, (entry) => entry.interval.key).values(),
		(group): TaskGroup => ({
			interval: group[0].interval,
			count: group.length,
			tables: Array.from(
				Map.groupBy(group.slice(0, limit), (entry) => entry.table),
				([{ key, label, href }, inTable]) => ({ key, label, href, runs: runs(inTable) })
			)
		})
	).sort((a, b) => a.interval.order - b.interval.order);
}

function runs(list: Entry[]): TaskRun[] {
	const result: TaskRun[] = [];
	const shown = new Set<string>();
	for (const { task, path, notices } of list) {
		const fresh = notices.filter((notice) => !shown.has(notice.id));
		fresh.forEach((notice) => shown.add(notice.id));
		const last = result.at(-1);
		if (last && fresh.length === 0 && last.path.join('\n') === path.join('\n')) {
			last.tasks.push(task);
		} else {
			result.push({ notices: fresh, path, tasks: [task] });
		}
	}
	return result;
}
