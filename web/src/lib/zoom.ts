import type { Bbox } from './types';

/**
 * The geometry of looking closer at a drawing. Places on the drawing are in its own units, PDF
 * points, and places in the pane that it is seen through are in pixels from the pane's top left.
 */

/** What is in sight: how large the drawing is, and which point of it is in the middle of the pane. */
export interface View {
	/** 1 is as large as fits the pane whole. */
	zoom: number;
	x: number;
	y: number;
}

export interface Pane {
	/** The area of the drawing that is shown at zoom 1. */
	box: Bbox;
	width: number;
	height: number;
}

export const MAX_ZOOM = 8;

const clamp = (value: number, low: number, high: number) => Math.min(Math.max(value, low), high);
const middle = (box: Bbox) => ({ x: (box[0] + box[2]) / 2, y: (box[1] + box[3]) / 2 });

/** The whole drawing. */
export function whole(box: Bbox): View {
	return { zoom: 1, ...middle(box) };
}

/** Pixels for each point of the drawing. */
export function scaleOf({ box, width, height }: Pane, zoom: number): number {
	return zoom * Math.min(width / (box[2] - box[0]), height / (box[3] - box[1]));
}

/** The point of the drawing that is at a place in the pane. */
export function pointAt(view: View, pane: Pane, left: number, top: number): { x: number; y: number } {
	const scale = scaleOf(pane, view.zoom);
	return {
		x: view.x + (left - pane.width / 2) / scale,
		y: view.y + (top - pane.height / 2) / scale
	};
}

/**
 * The nearest view that is allowed. The drawing covers the pane or, along a side where it is
 * smaller than the pane, stays in its middle, so it can't be dragged out of sight.
 */
export function clampView(view: View, pane: Pane): View {
	const zoom = clamp(view.zoom, 1, MAX_ZOOM);
	const { box } = pane;
	const scale = scaleOf(pane, zoom);
	if (!(scale > 0)) return whole(box);
	const along = (at: number, low: number, high: number, size: number) => {
		const half = size / scale / 2;
		return high - low <= half * 2 ? (low + high) / 2 : clamp(at, low + half, high - half);
	};
	return {
		zoom,
		x: along(view.x, box[0], box[2], pane.width),
		y: along(view.y, box[1], box[3], pane.height)
	};
}

/** Zooms so that what is at a place in the pane stays there. */
export function zoomAt(view: View, pane: Pane, zoom: number, left: number, top: number): View {
	const to = clamp(zoom, 1, MAX_ZOOM);
	const scale = scaleOf(pane, to);
	if (!(scale > 0)) return view;
	const { x, y } = pointAt(view, pane, left, top);
	return clampView(
		{ zoom: to, x: x - (left - pane.width / 2) / scale, y: y - (top - pane.height / 2) / scale },
		pane
	);
}

/** Moves the drawing by a distance in pixels, as a drag does. */
export function panBy(view: View, pane: Pane, right: number, down: number): View {
	const scale = scaleOf(pane, view.zoom);
	if (!(scale > 0)) return view;
	return clampView({ zoom: view.zoom, x: view.x - right / scale, y: view.y - down / scale }, pane);
}

/** The box around several boxes. */
export function around(boxes: Bbox[]): Bbox {
	return [
		Math.min(...boxes.map((b) => b[0])),
		Math.min(...boxes.map((b) => b[1])),
		Math.max(...boxes.map((b) => b[2])),
		Math.max(...boxes.map((b) => b[3]))
	];
}

function sight(view: View, pane: Pane): Bbox {
	const start = pointAt(view, pane, 0, 0);
	const end = pointAt(view, pane, pane.width, pane.height);
	return [start.x, start.y, end.x, end.y];
}

const holds = (outer: Bbox, inner: Bbox) =>
	outer[0] <= inner[0] && outer[1] <= inner[1] && outer[2] >= inner[2] && outer[3] >= inner[3];

/**
 * Brings every one of the boxes into view, moving back when they are too far apart for this zoom.
 * `readable` is the least number of pixels for each point to come in to, if the boxes allow it.
 * The view stays as it is when nothing would be gained.
 */
export function frame(view: View, pane: Pane, boxes: Bbox[], readable = 0): View {
	const base = scaleOf(pane, 1);
	if (boxes.length === 0 || !(base > 0)) return view;
	const box = around(boxes);
	// Room around the boxes, so that what they point at is in sight too.
	const room = Math.min(48, pane.width / 6, pane.height / 6);
	const most =
		Math.min(
			(pane.width - 2 * room) / Math.max(box[2] - box[0], 1),
			(pane.height - 2 * room) / Math.max(box[3] - box[1], 1)
		) / base;
	const zoom = clamp(Math.min(Math.max(view.zoom, readable / base), most), 1, MAX_ZOOM);
	if (zoom === view.zoom && holds(sight(view, pane), box)) return view;
	return clampView({ zoom, ...middle(box) }, pane);
}

/** Moves to the nearest of the boxes, unless one is in view. It never changes the zoom. */
export function glance(view: View, pane: Pane, boxes: Bbox[]): View {
	if (!(scaleOf(pane, view.zoom) > 0)) return view;
	const seen = sight(view, pane);
	const closest = nearest(boxes, view.x, view.y);
	if (closest < 0 || boxes.some((box) => holds(seen, box))) return view;
	return clampView({ zoom: view.zoom, ...middle(boxes[closest]) }, pane);
}

/** Which box is nearest to a point and no further from it than `reach`, or -1. */
export function nearest(boxes: Bbox[], x: number, y: number, reach = Infinity): number {
	let found = -1;
	let least = reach;
	boxes.forEach((box, i) => {
		const away = Math.hypot(
			Math.max(box[0] - x, 0, x - box[2]),
			Math.max(box[1] - y, 0, y - box[3])
		);
		if (away < least || (away === least && found < 0)) {
			found = i;
			least = away;
		}
	});
	return found;
}
