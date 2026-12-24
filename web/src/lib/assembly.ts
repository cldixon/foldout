import { figureHref } from './manual';
import type { Block, PartLine, PartRowData } from './types';

type Row = Block<PartRowData>;
export type AssemblyPlace = Pick<PartLine, 'partOf' | 'assembly' | 'breakdown'>;

/** False when both rows name the models they are for, and no model is in both. */
export function sameModel(a: Row, b: Row): boolean {
	const [one, other] = [a.annotation.data.usable_on, b.annotation.data.usable_on];
	return !one?.length || !other?.length || one.some((code) => other.includes(code));
}

/** The rows that a row is listed under. There are several when an assembly differs by model. */
export function parentRows(row: Row, byId: Map<string, Row>): Row[] {
	return row.annotation.links
		.filter((link) => link.type === 'component_of' && link.target)
		.map((link) => byId.get(link.target!))
		.filter((parent) => parent !== undefined)
		.filter((parent) => sameModel(row, parent));
}

/**
 * The rows that have to say which assembly they are in, because its own row is not in sight. The
 * first of several from the same assembly says it for the others.
 */
export function awayFromAssembly(rows: Pick<PartLine, 'id' | 'partOf'>[]): Set<string> {
	const shown = new Set(rows.map((row) => row.id));
	const key = (row?: Pick<PartLine, 'partOf'>) => row?.partOf.map((parent) => parent.id).join();
	return new Set(
		rows
			.filter(
				(row, i) =>
					row.partOf.length > 0 &&
					!row.partOf.some((parent) => shown.has(parent.id)) &&
					key(row) !== key(rows[i - 1])
			)
			.map((row) => row.id)
	);
}

/** For each row of a parts list, the assembly it is in and whether it is one itself. */
export function assemblyPlaces(manualId: string, rows: Row[]): Map<string, AssemblyPlace> {
	const byId = new Map(rows.map((row) => [row.annotation.block_id, row]));
	const parents = new Map(rows.map((row) => [row.annotation.block_id, parentRows(row, byId)]));
	const holders = new Set([...parents.values()].flat().map((row) => row.annotation.block_id));
	return new Map(
		rows.map(({ annotation }) => {
			const figure = annotation.data.see_figure;
			const found = annotation.links.some((link) => link.type === 'breakdown' && link.target);
			return [
				annotation.block_id,
				{
					partOf: parents.get(annotation.block_id)!.map((parent) => ({
						id: parent.annotation.block_id,
						partNumber: parent.annotation.data.part_number
					})),
					assembly: holders.has(annotation.block_id) || found,
					breakdown: figure && found ? { figure, href: figureHref(manualId, figure) } : null
				}
			];
		})
	);
}
