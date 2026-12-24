import { untrack } from 'svelte';
import { readJob, type Job, type JobPart, type JobRef } from '#lib/jobs.ts';

const browser = typeof window !== 'undefined';

/**
 * The jobs on this device. The library has no accounts yet, so they live in the browser's own
 * storage, and a job reaches someone else as a link that holds all of it.
 */
interface Stored {
	list: Job[];
	/** The job that "Add to job" adds to. */
	current: string | null;
}

const KEY = 'foldout:jobs';

export const jobs = $state<Stored & { ready: boolean; unsaved: boolean }>({
	list: [],
	current: null,
	ready: false,
	/** True when the browser refused to keep the last change. */
	unsaved: false
});

function stored(): Stored {
	try {
		const kept = JSON.parse(localStorage.getItem(KEY) ?? '{}');
		const list = (Array.isArray(kept?.list) ? kept.list : [])
			.map(readJob)
			.filter((job: Job | null) => job !== null) as Job[];
		const current = list.some((job) => job.id === kept.current) ? kept.current : null;
		return { list, current: current ?? list[0]?.id ?? null };
	} catch {
		return { list: [], current: null };
	}
}

/** Reads the jobs, and again whenever another tab changes them. The site's layout calls this. */
export function loadJobs() {
	untrack(() => Object.assign(jobs, stored(), { ready: true }));
	const changed = (event: StorageEvent) => {
		if (event.key === KEY || event.key === null) Object.assign(jobs, stored());
	};
	window.addEventListener('storage', changed);
	return () => window.removeEventListener('storage', changed);
}

/** What was just done to the current job, which `JobToast` shows for a moment. */
export const toast = $state<{ text: string; n: number }>({ text: '', n: 0 });

export function tell(text: string) {
	toast.text = text;
	toast.n++;
}

/** Makes a change on top of what is stored, which another tab may have changed since. */
function change(edit: (to: Stored) => void) {
	if (!browser) return;
	const to = jobs.unsaved
		? { list: $state.snapshot(jobs.list), current: jobs.current }
		: stored();
	edit(to);
	let unsaved = false;
	try {
		localStorage.setItem(KEY, JSON.stringify(to));
	} catch {
		// Storage can be full or switched off. The jobs then last as long as the tab.
		unsaved = true;
	}
	Object.assign(jobs, to, { ready: true, unsaved });
}

function changeJob(id: string, edit: (job: Job) => void) {
	change(({ list }) => {
		const job = list.find((job) => job.id === id);
		if (!job) return;
		edit(job);
		job.at = Date.now();
	});
}

/** Letters and digits, which is what a job's address can hold. */
const newId = () =>
	Array.from(crypto.getRandomValues(new Uint8Array(12)), (n) => (n % 36).toString(36)).join('');

/** Makes a job and the current one of it. Returns its id. */
export function createJob(from: Partial<Omit<Job, 'id' | 'at'>> = {}): string {
	const id = newId();
	change((to) => {
		const job = { title: 'New job', note: '', model: '', parts: [], refs: [], ...from };
		to.list.unshift({ ...job, id, at: Date.now() });
		to.current = id;
	});
	return id;
}

export function deleteJob(id: string) {
	change((to) => {
		to.list = to.list.filter((job) => job.id !== id);
		if (to.current === id) to.current = to.list[0]?.id ?? null;
	});
}

export function chooseJob(id: string) {
	change((to) => {
		if (to.list.some((job) => job.id === id)) to.current = id;
	});
}

export const updateJob = (id: string, facts: Partial<Pick<Job, 'title' | 'note' | 'model'>>) =>
	changeJob(id, (job) => Object.assign(job, facts));

export const setQuantity = (id: string, partId: string, quantity: number) =>
	changeJob(id, (job) => {
		const part = job.parts.find((part) => part.id === partId);
		if (part) part.quantity = quantity;
	});

export const removeFromJob = (id: string, blockId: string) =>
	changeJob(id, (job) => {
		job.parts = job.parts.filter((part) => part.id !== blockId);
		job.refs = job.refs.filter((ref) => ref.id !== blockId);
	});

const current = $derived(jobs.list.find((job) => job.id === jobs.current));
/** Looked up by every row of a long parts list, so it is worked out once. */
const ids = $derived(new Set([...(current?.parts ?? []), ...(current?.refs ?? [])].map((i) => i.id)));

export const currentJob = () => current;
export const inCurrentJob = (blockId: string) => ids.has(blockId);

/** Adds to the current job, which is made when there is none. */
export function addToJob(item: { part: JobPart } | { ref: JobRef }) {
	const id = (jobs.ready ? jobs : stored()).current ?? createJob();
	changeJob(id, (job) => {
		if ('part' in item) {
			if (!job.parts.some((part) => part.id === item.part.id)) job.parts.push(item.part);
		} else if (!job.refs.some((ref) => ref.id === item.ref.id)) job.refs.push(item.ref);
	});
}
