import { isHttpError } from '@sveltejs/kit';
import type { JobNotice, JobNotices } from '#lib/jobs.ts';
import { noticeText } from '#lib/reader.ts';
import type { Block, BlockDetail, Manual } from '#lib/types.ts';
import { api } from './api';
import { manualBlocks, type ManualBlocks } from './library';

/** How many blocks to ask the API about at once. */
const AT_ONCE = 8;

/**
 * The dangers, warnings and cautions that someone working from these blocks has to know: those
 * printed before a block that govern it, which the API works out, and those printed inside it.
 * The same words are often printed over many tables, and are given once with every block they
 * apply to.
 */
export async function noticesFor(
	fetch: typeof globalThis.fetch,
	ids: string[]
): Promise<JobNotices> {
	const manuals = new Map<string, Promise<ManualBlocks>>();
	const blocksOf = (id: string) => {
		const kept = manuals.get(id);
		if (kept) return kept;
		const data = api<Manual>(fetch, ['manuals', id]).then((manual) => manualBlocks(fetch, manual));
		manuals.set(id, data);
		return data;
	};

	const find = async (id: string): Promise<{ id: string; notices: Block[] | null }> => {
		let block: BlockDetail;
		try {
			block = await api<BlockDetail>(fetch, ['blocks', id]);
		} catch (cause) {
			if (isHttpError(cause, 404)) return { id, notices: null };
			throw cause;
		}
		const inside = noticesInside(await blocksOf(block.annotation.document_id), id);
		return { id, notices: [...block.notices, ...inside] };
	};

	const found = [];
	for (let i = 0; i < ids.length; i += AT_ONCE) {
		found.push(...(await Promise.all(ids.slice(i, i + AT_ONCE).map(find))));
	}

	const byWords = new Map<string, JobNotice>();
	for (const { id, notices } of found) {
		for (const { annotation, content } of notices ?? []) {
			const severity = String(annotation.data.severity ?? '');
			// A note is not a hazard, and a panel of them would bury the ones that are.
			if (severity === 'note') continue;
			const text = noticeText(content?.text ?? '', severity);
			const key = `${annotation.document_id} ${severity} ${text.toLowerCase()}`;
			const same = byWords.get(key);
			if (!same) {
				byWords.set(key, {
					id: annotation.block_id,
					severity,
					text,
					manualId: annotation.document_id,
					page: annotation.anchor.page,
					refs: [id]
				});
			} else if (!same.refs.includes(id)) same.refs.push(id);
		}
	}
	const rank = ['danger', 'warning', 'caution'];
	return {
		notices: [...byWords.values()].sort(
			(a, b) => rank.indexOf(a.severity) - rank.indexOf(b.severity)
		),
		missing: found.filter(({ notices }) => notices === null).map(({ id }) => id)
	};
}

/** The notices printed somewhere under a block. A block's descendants come right after it. */
function noticesInside({ blocks, at }: ManualBlocks, id: string): Block[] {
	const start = at.get(id);
	if (start === undefined) return [];
	const inside = new Set([id]);
	const notices = [];
	for (let i = start + 1; i < blocks.length; i++) {
		const { block_id, parent_id, type } = blocks[i].annotation;
		if (!parent_id || !inside.has(parent_id)) break;
		inside.add(block_id);
		if (type === 'notice') notices.push(blocks[i]);
	}
	return notices;
}
