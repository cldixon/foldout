/**
 * How often a maintenance task is done, worked out from the form that the manual prints: "mo",
 * "6 mos", "8K hrs^2", "as req’d". Forms that could mean more than one thing are not guessed at.
 */
export interface Interval {
	/** Names the interval in addresses, such as "6-months". */
	key: string;
	/** In plain words, such as "Every 6 months". */
	label: string;
	/** Shortest first, then hours of operation, then what has no length. */
	order: number;
}

export interface Frequency {
	interval: Interval;
	/** The whole of it in plain words, when there is more to it: "Every month or at 250 operating hours". */
	label: string;
	/** The footnotes that the printed form refers to, such as "1" in "yr^1". */
	notes: string[];
}

export const OTHER: Interval = { key: 'other', label: 'Other intervals', order: 1e8 };

type Kind = 'calendar' | 'operating' | 'condition';

const UNITS: { name: string; pattern: RegExp; hours: number }[] = [
	{ name: 'hour', pattern: /^(hrs?|hours?)$/, hours: 1 },
	// A shift has no printed length. It comes more than once a day, so it goes just before one.
	{ name: 'shift', pattern: /^(sh|shifts?)$/, hours: 12 },
	{ name: 'day', pattern: /^days?$/, hours: 24 },
	{ name: 'week', pattern: /^(wks?|weeks?)$/, hours: 168 },
	{ name: 'month', pattern: /^(mos?|months?)$/, hours: 730.5 },
	{ name: 'year', pattern: /^(yrs?|years?)$/, hours: 8766 }
];

/** From a day up, manuals count hours that the machine has run: "250 hrs" is not ten days. */
const OPERATING_FROM = 24;

function part(printed: string): { kind: Kind; interval: Interval } | null {
	const text = printed.trim().toLowerCase().replace(/\s+/g, ' ');
	if (/^as (req[’']?d\.?|required|needed)$/.test(text)) {
		return {
			kind: 'condition',
			interval: { key: 'as-required', label: 'As required', order: 1e7 }
		};
	}
	if (/^per (mfg|mfr|manufacturer)\.?$/.test(text)) {
		return {
			kind: 'condition',
			interval: { key: 'per-manufacturer', label: 'As the manufacturer says', order: 1e7 + 1 }
		};
	}
	const match = text.match(/^(?:(\d+)(k)? ?)?(op )?([a-z]+)$/);
	const unit = match && UNITS.find(({ pattern }) => pattern.test(match[4]));
	if (!unit) return null;
	const n = Number(match[1] ?? 1) * (match[2] ? 1000 : 1);
	if (n === 0) return null;
	if (match[3] && unit.name !== 'hour') return null;
	if (unit.name === 'hour' && (match[3] || n >= OPERATING_FROM)) {
		return {
			kind: 'operating',
			interval: {
				key: `${n}-operating-hours`,
				label: `At ${n.toLocaleString('en')} operating hours`,
				order: 1e6 + n
			}
		};
	}
	return {
		kind: 'calendar',
		interval: {
			key: n === 1 ? unit.name : `${n}-${unit.name}s`,
			label: n === 1 ? `Every ${unit.name}` : `Every ${n} ${unit.name}s`,
			order: n * unit.hours
		}
	};
}

const lowerFirst = (text: string) => text.charAt(0).toLowerCase() + text.slice(1);

export function readFrequency(printed: string): Frequency {
	const notes = noteMarks(printed);
	const parts = printed.replace(/\^\d+/g, '').split('/').map(part);
	const known = parts.filter((p) => p !== null);
	const of = (kind: Kind) => known.filter((p) => p.kind === kind);
	const [calendar, operating, condition] = [of('calendar'), of('operating'), of('condition')];
	// "2/yrs" may be twice a year or every two years, and "3 yrs/5 yrs" is two intervals in turn.
	if (known.length < parts.length || [calendar, operating, condition].some((p) => p.length > 1)) {
		return { interval: OTHER, label: OTHER.label, notes };
	}
	// "mo/250 hrs" is whichever comes first, so it belongs with what the calendar brings round.
	const [first, ...rest] = [...calendar, ...operating, ...condition].map((p) => p.interval);
	return {
		interval: first,
		label: [first.label, ...rest.map((i) => lowerFirst(i.label))].join(' or '),
		notes
	};
}

/** The footnotes that a text refers to: "Cable insulation test^1." has "1". */
export function noteMarks(text: string): string[] {
	return Array.from(text.matchAll(/\^(\d+)/g), (match) => match[1]);
}

/** A row's words as they look on the page: "yr^1" is "yr¹" and "40^oF" is "40°F". */
export function asPrinted(text: string): string {
	return text
		.replace(/\^o(?=[CF]\b)/g, '°')
		.replace(/\^(\d+)/g, (_, digits: string) =>
			digits.replace(/\d/g, (digit) => '⁰¹²³⁴⁵⁶⁷⁸⁹'[Number(digit)])
		)
		.replace(/\s+/g, ' ')
		.trim();
}
