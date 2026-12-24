/**
 * Source, maintenance and recoverability (SMR) codes in plain words.
 *
 * The meanings follow the introduction of the parts catalog TM 9-6115-672-24P, section 1,
 * paragraph 3b. A letter that it does not explain gets no meaning here: it is shown as printed.
 */

export type Service = 'army' | 'air_force' | 'usmc';
export type SmrCodes = Partial<Record<Service, string>>;

const SERVICES: { service: Service; name: string }[] = [
	{ service: 'army', name: 'Army' },
	{ service: 'air_force', name: 'Air Force' },
	{ service: 'usmc', name: 'Marine Corps' }
];

/** What the source code says to do to get the part. */
export type Way =
	| 'order'
	| 'kit'
	| 'make'
	| 'assemble'
	| 'order-above'
	| 'salvage'
	| 'drawing'
	| 'not-stocked'
	| 'unknown';

export interface SmrMeaning {
	/** The code as printed. */
	code: string;
	way: Way;
	/** One sentence for each thing that the code says. */
	source: string;
	/** Null when the code stops before it says, or says it with a letter that has no known meaning. */
	replace: string | null;
	repair: string | null;
	/** What the code leaves out, and any letters that have no known meaning. */
	unread: string[];
}

/** The levels of maintenance, as said after "at". */
const LEVEL: Record<string, string> = {
	O: 'unit level',
	F: 'direct support or intermediate level',
	H: 'general support level',
	L: 'a specialized repair activity',
	D: 'depot level'
};

const STOCKED = 'Stocked: order it by its stock number.';
const IN_KIT = 'Comes only as part of a kit: order the complete kit.';

const SOURCE: Record<string, { way: Way; text: string }> = {
	PA: { way: 'order', text: STOCKED },
	PB: { way: 'order', text: STOCKED },
	PC: { way: 'order', text: `${STOCKED} It deteriorates in storage.` },
	PD: { way: 'order', text: STOCKED },
	PE: { way: 'order', text: STOCKED },
	PF: { way: 'order', text: STOCKED },
	PG: { way: 'order', text: STOCKED },
	KB: { way: 'kit', text: IN_KIT },
	KD: { way: 'kit', text: IN_KIT },
	KF: { way: 'kit', text: IN_KIT },
	...Object.fromEntries(
		Object.entries(LEVEL).flatMap(([letter, level]) => [
			[`M${letter}`, { way: 'make', text: `Not ordered: made at ${level} from bulk material.` }],
			[`A${letter}`, { way: 'assemble', text: `Not ordered: assembled at ${level} from its parts.` }]
		])
	),
	XA: { way: 'order-above', text: 'Not ordered by itself: order the assembly it belongs to.' },
	XB: {
		way: 'salvage',
		text: 'Look for it in salvage first. If there is none, order it by maker code and part number.'
	},
	XC: {
		way: 'drawing',
		text: 'The code for an installation drawing, diagram or instruction sheet, known by its maker’s part number.'
	},
	XD: {
		way: 'not-stocked',
		text: 'Not stocked: order it by maker code and part number if it has no stock number.'
	}
};

const REPLACE: Record<string, string> = {
	C: 'Replaced by the crew or operator, or at a higher level.',
	O: 'Replaced at unit level or higher.',
	F: 'Replaced at direct support or intermediate level, or higher.',
	H: 'Replaced at general support level or higher.',
	L: 'Replaced at a specialized repair activity or higher.',
	D: 'Replaced at depot level.'
};

const REPAIR: Record<string, string> = {
	O: 'Can be fully repaired at unit level or higher.',
	F: 'Can be fully repaired at direct support or intermediate level, or higher.',
	H: 'Can be fully repaired at general support level or higher.',
	L: 'Can be fully repaired at a specialized repair activity or higher.',
	D: 'Can be fully repaired at depot level.',
	Z: 'Not repairable.',
	B: 'Not repaired, but it may be reconditioned by adjusting or lubricating it.'
};

const DISPOSE: Record<string, string> = {
	Z: 'Discard it when it fails.',
	O: 'When it is not worth repairing, it is disposed of at unit level.',
	F: 'When it is not worth repairing, it is disposed of at direct support or intermediate level.',
	H: 'When it is not worth repairing, it is disposed of at general support level.',
	D: 'When lower levels cannot repair it, return it to the depot.',
	L: 'Only a specialized repair activity or higher may dispose of it.',
	A: 'It needs special handling or disposal: follow the instructions for it.'
};

const lookup = <T>(table: Record<string, T>, key: string): T | undefined =>
	Object.hasOwn(table, key) ? table[key] : undefined;

/** Reads one code, such as "PAOZZ", as far as it goes. */
export function readSmr(printed: string): SmrMeaning {
	const code = printed.trim();
	const letters = code.toUpperCase();
	const unread: string[] = [];

	const source = lookup(SOURCE, letters.slice(0, 2));
	if (!source && letters) unread.push(`No meaning is known for “${code.slice(0, 2)}” at its start.`);

	const place = (table: Record<string, string>, at: number, ordinal: string) => {
		const letter = letters[at];
		if (!letter) return null;
		const text = lookup(table, letter);
		if (!text) unread.push(`No meaning is known for “${code[at]}” as its ${ordinal} letter.`);
		return text ?? null;
	};
	const replace = place(REPLACE, 2, 'third');
	const repair = place(REPAIR, 3, 'fourth');
	const dispose = place(DISPOSE, 4, 'fifth');

	if (!letters) unread.push('No code is printed.');
	else if (letters.length < 3) {
		unread.push('The code stops here: it does not say who replaces or repairs the part.');
	} else if (letters.length === 3) {
		unread.push('The code stops here: it does not say whether the part is repaired.');
	} else if (letters.length === 4) {
		unread.push('The code stops here: it does not say what to do with a failed part.');
	} else if (letters.length > 5) {
		unread.push(`No meaning is known for “${code.slice(5)}” at its end.`);
	}

	return {
		code,
		way: source?.way ?? 'unknown',
		source: source?.text ?? '',
		replace,
		repair: [repair, dispose].filter(Boolean).join(' ') || null,
		unread
	};
}

/** What the services say about something, with the services that say the same named together. */
export interface Said<T> {
	/** Empty when every service that has a code says this. */
	services: string;
	value: T;
}

/** Groups the services of one row by what `of` finds in their codes, in the printed order. */
export function byService<T>(codes: SmrCodes, of: (meaning: SmrMeaning) => T): Said<T>[] {
	const said: { names: string[]; value: T }[] = [];
	for (const { service, name } of SERVICES) {
		const code = codes[service];
		if (!code?.trim()) continue;
		const value = of(readSmr(code));
		const same = said.find((s) => s.value === value);
		if (same) same.names.push(name);
		else said.push({ names: [name], value });
	}
	return said.map(({ names, value }) => ({
		services: said.length > 1 ? names.join(' and ') : '',
		value
	}));
}

/** What to do to get the part, in a few words. */
export const WAY: Record<Way, string> = {
	order: 'Can be ordered',
	kit: 'Order the kit it comes in',
	make: 'Made locally, not ordered',
	assemble: 'Assembled locally, not ordered',
	'order-above': 'Order the assembly it belongs to',
	salvage: 'Salvage first, then order by part number',
	drawing: 'The code is for a drawing or instruction sheet',
	'not-stocked': 'Not stocked, but can be ordered',
	unknown: 'The code does not say how to get it'
};

const HINT: Partial<Record<Way, string>> = {
	kit: 'Comes in a kit',
	make: 'Made locally',
	assemble: 'Assembled locally',
	'order-above': 'Order the assembly',
	salvage: 'Salvage, or order by part number',
	'not-stocked': 'Not stocked'
};

/** A few words for a row of a parts list, only when the part is not simply ordered from stock. */
export function smrHint(codes: SmrCodes | undefined): string {
	const ways = byService(codes ?? {}, (m) => m.way).map((s) => s.value);
	if (ways.length === 0) return '';
	if (ways.length === 1) return HINT[ways[0]] ?? '';
	if (ways.every((way) => way === 'make' || way === 'assemble')) return 'Made or assembled locally';
	return 'How to get it differs by service';
}
