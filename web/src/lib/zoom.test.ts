/// <reference types="bun" />
import { describe, expect, test } from 'bun:test';
import type { Bbox } from './types';
import {
	clampView,
	frame,
	glance,
	MAX_ZOOM,
	nearest,
	panBy,
	pointAt,
	scaleOf,
	whole,
	zoomAt,
	type Pane,
	type View
} from './zoom';

/** A drawing of 400 by 600 points, not at the page's corner, in a pane that is wider than it. */
const box: Bbox = [100, 50, 500, 650];
const pane: Pane = { box, width: 800, height: 600 };

const close = (view: View, to: View) => {
	expect(view.zoom).toBeCloseTo(to.zoom, 6);
	expect(view.x).toBeCloseTo(to.x, 6);
	expect(view.y).toBeCloseTo(to.y, 6);
};

test('zoom 1 fits the whole drawing in the pane', () => {
	expect(scaleOf(pane, 1)).toBe(1);
	expect(scaleOf({ ...pane, width: 200 }, 1)).toBe(0.5);
	expect(whole(box)).toEqual({ zoom: 1, x: 300, y: 350 });
});

describe('clampView', () => {
	test('keeps the drawing in the middle while it is smaller than the pane', () => {
		expect(clampView({ zoom: 1, x: 0, y: 9999 }, pane)).toEqual(whole(box));
		// At 1.5 it is 600 pixels wide, still less than the pane, and taller than it.
		expect(clampView({ zoom: 1.5, x: 0, y: 0 }, pane)).toEqual({ zoom: 1.5, x: 300, y: 250 });
	});

	test('stops at each edge of the drawing', () => {
		expect(clampView({ zoom: 4, x: -500, y: -500 }, pane)).toEqual({ zoom: 4, x: 200, y: 125 });
		expect(clampView({ zoom: 4, x: 5000, y: 5000 }, pane)).toEqual({ zoom: 4, x: 400, y: 575 });
	});

	test('holds the zoom to its limits', () => {
		expect(clampView({ zoom: 0.2, x: 0, y: 0 }, pane).zoom).toBe(1);
		expect(clampView({ zoom: 99, x: 0, y: 0 }, pane).zoom).toBe(MAX_ZOOM);
	});

	test('shows the whole drawing while the pane has no size', () => {
		expect(clampView({ zoom: 3, x: 0, y: 0 }, { box, width: 0, height: 0 })).toEqual(whole(box));
	});
});

describe('zoomAt', () => {
	test('leaves the point under the pointer where it is', () => {
		const start: View = { zoom: 3, x: 300, y: 350 };
		const under = pointAt(start, pane, 250, 400);
		for (const zoom of [3.5, 5, 8]) {
			const after = pointAt(zoomAt(start, pane, zoom, 250, 400), pane, 250, 400);
			expect(after.x).toBeCloseTo(under.x, 6);
			expect(after.y).toBeCloseTo(under.y, 6);
		}
	});

	test('comes back to the whole drawing', () => {
		close(zoomAt({ zoom: 6, x: 180, y: 120 }, pane, 0.5, 700, 20), whole(box));
	});
});

describe('panBy', () => {
	test('moves the drawing with the pointer', () => {
		close(panBy({ zoom: 4, x: 300, y: 350 }, pane, 40, -80), { zoom: 4, x: 290, y: 370 });
	});

	test('does nothing when the whole drawing is in view', () => {
		close(panBy(whole(box), pane, 300, 300), whole(box));
	});
});

describe('frame', () => {
	const callout: Bbox = [200, 200, 210, 210];

	test('puts a callout that is out of sight in the middle, at the same zoom', () => {
		close(frame({ zoom: 4, x: 400, y: 575 }, pane, [callout]), { zoom: 4, x: 205, y: 205 });
	});

	test('leaves the view alone when everything is in it', () => {
		const view: View = { zoom: 4, x: 230, y: 230 };
		expect(frame(view, pane, [callout])).toBe(view);
		expect(frame(view, pane, [])).toBe(view);
		expect(frame(whole(box), pane, [callout])).toEqual(whole(box));
	});

	test('moves back until callouts that are far apart all fit', () => {
		const far: Bbox = [450, 600, 460, 610];
		const view = frame({ zoom: 8, x: 205, y: 205 }, pane, [callout, far]);
		expect(view.zoom).toBeLessThan(2);
		const start = pointAt(view, pane, 0, 0);
		const end = pointAt(view, pane, pane.width, pane.height);
		expect(start.y).toBeLessThan(callout[1]);
		expect(end.y).toBeGreaterThan(far[3]);
	});

	test('comes in until it is readable, and never moves back for that', () => {
		expect(frame(whole(box), pane, [callout], 2).zoom).toBe(2);
		expect(frame({ zoom: 5, x: 300, y: 350 }, pane, [callout], 2).zoom).toBe(5);
	});
});

describe('glance', () => {
	const near: Bbox = [300, 300, 310, 310];
	const far: Bbox = [120, 600, 130, 610];

	test('stays when one of the callouts is in view', () => {
		const view: View = { zoom: 4, x: 300, y: 300 };
		expect(glance(view, pane, [far, near])).toBe(view);
	});

	test('goes to the nearest one without a change of zoom', () => {
		close(glance({ zoom: 8, x: 400, y: 200 }, pane, [far, near]), { zoom: 8, x: 305, y: 305 });
	});
});

test('nearest finds the closest box within reach', () => {
	const boxes: Bbox[] = [
		[0, 0, 10, 10],
		[20, 0, 30, 10]
	];
	expect(nearest(boxes, 12, 5, 5)).toBe(0);
	expect(nearest(boxes, 18, 5, 5)).toBe(1);
	expect(nearest(boxes, 25, 5, 0)).toBe(1);
	expect(nearest(boxes, 15, 40, 5)).toBe(-1);
	expect(nearest([], 0, 0)).toBe(-1);
});
