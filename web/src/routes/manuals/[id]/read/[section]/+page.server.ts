import { error, redirect } from '@sveltejs/kit';
import { readHref } from '#lib/manual.ts';
import { blockHref, manualBlocks, unitNodes } from '#lib/server/library.ts';
import type { PageServerLoad } from './$types';

export const load: PageServerLoad = async ({ fetch, params, parent }) => {
	const { manual } = await parent();
	const data = await manualBlocks(fetch, manual);
	const index = data.units.findIndex((unit) => unit.key === params.section);
	if (index < 0) {
		// Any heading has an address. One inside a unit leads to its place there.
		const inner = data.blocks.find(
			({ annotation }) => annotation.key === params.section && annotation.type === 'section'
		);
		const href = inner && blockHref(data, inner.annotation.block_id);
		if (href) redirect(307, href);
		error(404, 'Not found');
	}
	const unit = data.units[index];
	const near = (n: number) => {
		const other = data.units[n];
		return other
			? { href: readHref(params.id, other.key), label: [other.eyebrow, other.title].join(' ') }
			: null;
	};
	return { unit: unit.key, nodes: unitNodes(data, unit), previous: near(index - 1), next: near(index + 1) };
};
